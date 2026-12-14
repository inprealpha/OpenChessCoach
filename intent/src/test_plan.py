import random
import unittest
from unittest.mock import patch

import chess

from demo import GOALS, TARGET, PREFIX, board
from ask import analyze, query
from restoration import restore
from witness import check_capture, check_immunity, find
from twins import replace_push, sibling_options
from study import lesson
import tempo
from plan import least_cost_reply, partitions, pawn_challenges, pawn_sources, price, project, shortlist, values


class Math(unittest.TestCase):
    def test_minimax_and_shift(self):
        rng=random.Random(11)
        for _ in range(250):
            rows={}
            for i in range(8):
                k,r=rng.randrange(-300,300),rng.randrange(-300,300)
                empty=rng.randrange(3)
                rows[str(i)]=[None if empty==1 else [k],None if empty==2 else [r]]
            last=0
            for exit_cost in [0,10,20,50,100,150,300]:
                t,q,c,v=price(rows,exit_cost)
                guarantee=min(max(k,r-exit_cost) for k,r,_ in map(values,rows.values()))
                self.assertEqual(t,v-guarantee)
                self.assertTrue(last<=t<=exit_cost)
                for margin in (10,50,100):
                    offer=least_cost_reply(rows,margin)
                    self.assertEqual(t>=margin,offer is not None and offer[0]+margin<=exit_cost)
                self.assertEqual(c,values(rows[q])[2]-v)
                shifted={u:[[p[0]+391] if p else None for p in pair] for u,pair in rows.items()}
                self.assertEqual(price(shifted,exit_cost)[:3],(t,q,c))
                selected={u:rows[u] for u in shortlist(rows,4,exit_cost)}
                self.assertLessEqual(price(selected,exit_cost,v)[0],t)
                self.assertGreaterEqual(price(selected,exit_cost)[0],price(selected,exit_cost,v)[0])
                last=t

    def test_opponent_self_cost(self):
        rows={"normal":[[20],[15]],"pointless":[None,[300]],"relevant":[[-80],[40]]}
        self.assertEqual(price(rows,100),(80,"relevant",20,20))
        self.assertEqual(price(rows,10)[0],0)

    def test_nested_projects(self):
        buckets={(True,True):[1], (False,True):[3],(False,False):[2]}
        self.assertEqual(project(buckets,0),[[1],[3]])
        self.assertEqual(project(buckets,1),[[3],[2]])
        self.assertEqual(values(project(buckets,0))[2],values(project(buckets,1))[2])


class PawnProof(unittest.TestCase):
    def test_all_origins_against_independent_relaxed_walk(self):
        # In the empty-board relaxation grant all diagonal captures and forward
        # moves. Double pushes add no reachable endpoint. Promotion ends a pawn.
        for color in chess.COLORS:
            for s in range(8,56):
                b=chess.Board(None)
                b.set_piece_at(s,chess.Piece(chess.PAWN,color))
                pending={s}
                seen=set()
                attacks=set()
                while pending:
                    t=pending.pop()
                    seen.add(t)
                    b.remove_piece_at(s)
                    b.set_piece_at(t,chess.Piece(chess.PAWN,color))
                    diag=set(b.attacks(t))
                    b.remove_piece_at(t)
                    b.set_piece_at(s,chess.Piece(chess.PAWN,color))
                    attacks.update(diag)
                    steps=diag|{t+(8 if color else -8)}
                    pending.update(x for x in steps if 8<=x<56 and x not in seen)
                for target in chess.SQUARES:
                    self.assertEqual(s in pawn_sources(b,target,color),target in attacks)

    def test_actual_and_twin(self):
        a,b=board("e5","Nd5"),board("e6","Nd5")
        self.assertEqual({s for s in chess.SQUARES if a.piece_at(s)!=b.piece_at(s)}, {chess.E5,chess.E6})
        self.assertEqual((a.turn,a.castling_rights,a.ep_square),(b.turn,b.castling_rights,b.ep_square))
        self.assertEqual(pawn_sources(a,TARGET,chess.BLACK),{chess.F7:(chess.E6,)})
        self.assertEqual(list(pawn_challenges(a,TARGET)),[])
        self.assertEqual([b.san(q) for q in pawn_challenges(b,TARGET)],["exd5"])
        c=board("g6","Nd5")
        self.assertEqual([c.san(q) for q in pawn_challenges(c,TARGET)],["e6"])
        self.assertEqual(pawn_sources(board("e5","Nd5 f5"),TARGET,chess.BLACK),{})

    def test_file_change_is_possible(self):
        b=board("e5","Nd5 Be6 f4 Nf6 f5 h6 fxe6 fxe6")
        self.assertTrue(b.is_attacked_by(chess.BLACK,TARGET))
        self.assertEqual(b.piece_at(chess.E6),chess.Piece(chess.PAWN,chess.BLACK))
        self.assertIn(chess.E6,b.attackers(chess.BLACK,TARGET))

    def test_legal_capture_witnesses(self):
        b=board("e5","Nd5")
        original=b.fen()
        result=find(b,TARGET)
        self.assertEqual(result["status"],"capture")
        self.assertFalse(check_immunity(b,TARGET))
        self.assertEqual(result["capture_line"],check_capture(b,TARGET,result["capture"]))
        self.assertEqual(original,b.fen())
        self.assertTrue(check_immunity(board("e5","Nd5 f5"),TARGET,chess.BLACK))
        for path in ("0000","h7h6","g8f6 d5f6","a7a5","g8f6 a1b1 f6d5"):
            with self.assertRaises(ValueError):
                check_capture(b,TARGET,path)

    def test_pawn_proof_question(self):
        data=analyze(PREFIX.format("e5"),"Nd5",hold="d5",related=True,challenge=True,mode="facts")
        self.assertEqual(data["pawn_test"]["status"],"capture")
        self.assertEqual(data["pawn_test"]["piece"],"queen")
        self.assertEqual([t["pawn_test"]["challenge"] for t in data["related_tests"]],["e6d5","e7e6"])
        self.assertEqual([len(t["pawn_test"]["capture"].split()) for t in data["related_tests"]],[1,3])
        with self.assertRaises(ValueError):
            analyze("e4 e5","Bc4",hold="c4",mode="facts",challenge=True)

    def test_pinned_pawn(self):
        b=chess.Board("4k3/8/4p3/3N4/8/8/8/K3R3 b - - 0 1")
        self.assertTrue(b.is_valid())
        self.assertIn(chess.E6,pawn_sources(b,TARGET,chess.BLACK))
        self.assertEqual(list(pawn_challenges(b,TARGET)),[])
        for m in ("Kd7","Ka2"): b.push_san(m)
        self.assertEqual([b.san(q) for q in pawn_challenges(b,TARGET)],["exd5"])


class Temporal(unittest.TestCase):
    def test_same_knight_or_retake(self):
        b=board("e5","Nd5 Be6")
        m=b.parse_san("c3")
        self.assertFalse(GOALS["same knight"].holds(b,m))
        self.assertTrue(GOALS["e4 backup"].holds(b,m))
        b=board("e6","Nd5 exd5")
        self.assertTrue(GOALS["e4 backup"].holds(b,b.parse_san("exd5")))
        self.assertFalse(GOALS["e4 backup"].holds(b,b.parse_san("c3")))

    def test_pinned_backup(self):
        b=chess.Board("k3r3/8/4b3/3N4/4P3/8/8/4K2R w - - 0 1")
        self.assertTrue(b.is_valid())
        self.assertFalse(GOALS["e4 backup"].holds(b,b.parse_san("Rh2")))
        b.push_san("Rh2")
        b.push_san("Bxd5")
        self.assertNotIn(chess.Move.from_uci("e4d5"),b.legal_moves)

    def test_partition_and_board_preservation(self):
        for change in ("e5","e6","b6","g6","Nf6"):
            b=board(change,"Nd5")
            for q in list(b.legal_moves):
                b.push(q)
                fen=b.fen()
                hist=list(b.move_stack)
                buckets=partitions(b,GOALS.values())
                self.assertEqual(set(b.legal_moves),{m for moves in buckets.values() for m in moves})
                self.assertNotIn((True,False),buckets)
                self.assertEqual(sum(map(len,buckets.values())),b.legal_moves.count())
                self.assertEqual(b.fen(),fen)
                self.assertEqual(b.move_stack,hist)
                b.pop()


class TeachingCases(unittest.TestCase):
    def test_reallocated_tempo(self):
        root=board("e5")
        self.assertEqual(replace_push(root,9).fen(),board("e6").fen())
        latent=restore(root,9,13)
        self.assertEqual(latent.fen(),board("b6").fen())
        self.assertEqual({s for s in chess.SQUARES if root.piece_at(s)!=latent.piece_at(s)}, {chess.E5,chess.E7})
        self.assertFalse(root.has_legal_en_passant() or latent.has_legal_en_passant())
        latent.push_san("Nd5")
        self.assertEqual([latent.san(q) for q in pawn_challenges(latent,TARGET)],["e6"])
        tests=list(sibling_options(root,root.parse_san("Nd5")))
        self.assertTrue(any(t["change"]=="e7e6" and t["level"]==3 for t in tests))

    def test_relative_pin_is_not_absolute(self):
        b=board("e5","Nd5 Nf6 Bg5")
        self.assertFalse(b.is_pinned(chess.BLACK,chess.F6))
        self.assertEqual(chess.between(chess.G5,chess.D8)&b.occupied,chess.BB_F6)
        b.push_san("Nxd5")
        self.assertEqual(b.piece_type_at(chess.D8),chess.QUEEN)
        b.push_san("Bxd8")
        self.assertTrue(board("e5","Nd5 Nf6 Bg5 Qa5+").is_check())

    def test_abandon_the_recapture(self):
        b=board("e5","Nd5 Nf6 Bg5 Nxd5 exd5")
        self.assertEqual(b.piece_at(chess.D5),chess.Piece(chess.PAWN,chess.WHITE))
        self.assertEqual(b.piece_at(chess.G5),chess.Piece(chess.BISHOP,chess.WHITE))
        b.push_san("Qxg5")
        b=board("e5","Nd5 Nf6 Bg5 Qa5+ Bd2")
        self.assertIn(chess.A5,b.attacks(chess.D2))
        b.push_san("Nxd5")
        self.assertEqual(b.piece_at(chess.A5),chess.Piece(chess.QUEEN,chess.BLACK))
        b.push_san("Bxa5")

    def test_square_and_escape(self):
        z=lesson()
        self.assertEqual((z["white_moves"],z["strict"],z["recapture"]),(41,0,33))
        self.assertEqual(z["a3_c2_after_b4"],["c3","c4"])
        self.assertEqual(z["dual_support"],["c4"])
        self.assertEqual(z["black_replies"],35)
        for move in ("exd5","cxd5"):
            self.assertTrue(z["changed_support"]["Nxd5"][move]["attacks_Nc6"])
            self.assertEqual(len(z["changed_support"]["Nxd5"][move]["pawn_support"]),1)

    def test_corrected_development_goal(self):
        san="d4 d5 Nc3 c6 Bf4 Nd7 e4 dxe4 Nxe4"
        for q in ("Nf3","Qe2"):
            head,b,goals=query(san,"Nb6",instead="Ngf6",after=q)
            choices=head["specified_reply"]["legal_choices"]
            self.assertEqual(set(choices["next"]),{"Nf6","Nh6"})
            self.assertIn("Be6",choices["any_minor"])
            b.push_san(q)
            for answer in ("Nf6","Nh6","Be6"):
                line=b.copy()
                line.push_san(answer)
                self.assertFalse(line.is_pinned(chess.BLACK,chess.E7))
                line.push_san("Nd6+")
                self.assertEqual(line.is_pinned(chess.BLACK,chess.E7),q=="Qe2" and answer!="Be6")
                self.assertEqual(chess.Move.from_uci("e7d6") in line.legal_moves,q!="Qe2" or answer=="Be6")
                if q=="Qe2" and answer=="Nf6":
                    self.assertEqual({line.san(m) for m in line.legal_moves},{"Kd7","Qxd6"})
                line.push_san("Qxd6")
                line.push_san("Bxd6")

    def test_home_bishop(self):
        z=tempo.logic()
        self.assertEqual(z["g4"]["responses_taking_c4"],["Bxc4"])
        self.assertEqual(z["g4"]["g4_protected_by"],["g1","f3","h3"])
        for m in ("Nce2","Nde2"):
            self.assertFalse(z[m]["responses_taking_c4"])


class Questions(unittest.TestCase):
    def test_no_engine_needed(self):
        answer=analyze(PREFIX.format("e5"),"Nd5",hold="d5",backup="e4",mode="facts",related=True)
        self.assertEqual(answer["geometry"]["possible_origins_overestimate"],{"f7":["e6"]})
        self.assertEqual(answer["geometry"]["pawn_immunity"],"not proved")
        self.assertNotIn("estimates",answer)
        self.assertEqual(answer["availability"]["available_after_this_many_live_replies"],{"keep":32,"retake":35})
        self.assertEqual([t["geometry"]["legal_pawn_challenges_now"] for t in answer["related_tests"]],
                         [["exd5"],["e6"]])

    def test_move_or_effect(self):
        _,b,goals=query("e4 e5","d3",instead="d4")
        b.push_san("Nc6")
        m=b.parse_san("d4")
        self.assertFalse(goals["next"].holds(b,m))
        self.assertTrue(goals["arrival"].holds(b,m))
        _,b,goals=query("a3 e5","Nf3",instead="d4")
        b.push_san("e4")
        m=b.parse_san("d4")
        self.assertTrue(goals["next"].holds(b,m))
        self.assertFalse(goals["contact"].holds(b,m))

    def test_proposal_enables_step(self):
        san=PREFIX.format("e5")+" Nd5 Nf6"
        _,b,goals=query(san,"c4",next_move="a3c2")
        b.push_san("b4")
        self.assertTrue(goals["next"].holds(b,b.parse_san("Nc2")))
        with self.assertRaises(ValueError):
            query(san,"c4",next_move="a6a5")
        _,b,goals=query(tempo.PREFIX,"Rg1",instead="g4")
        b.push_san("Nb6")
        self.assertTrue(goals["next"].holds(b,b.parse_san("g4")))

    def test_reply_condition(self):
        san=PREFIX.format("e5")+" Nd5 Nf6"
        data=analyze(san,"c4",next_move="a3c2",after="b4",mode="facts")
        self.assertEqual(data["specified_reply"]["uci"],"b5b4")
        self.assertEqual(data["availability"]["available_after_this_many_live_replies"]["next"],1)
        with self.assertRaises(ValueError):
            analyze(san,"c4",next_move="a3c2",after="b6",mode="facts")

    def test_exposed_line_or_protected_recapture(self):
        data=analyze(PREFIX.format("e5"),"Nd5",hold="d5",backup="e4",after="Nf6",
                     test=["Bg5","c4","Nxf6+"],mode="facts")
        cases=data["continuations"]
        refutation=cases["Bg5"]["captures"][0]["other_captures_through_vacated_square"]
        self.assertEqual([(x["san"],x["victim"]["piece"]) for x in refutation],[("Bxd8","queen")])
        self.assertEqual(cases["c4"]["supporting_pawns"],["c4","e4"])
        answers={r["san"]:r for r in cases["c4"]["captures"][0]["recaptures"]}
        self.assertEqual(answers["exd5"]["supporting_pawns"],["c4"])
        self.assertIn({"square":"c6","piece":"knight"},answers["exd5"]["geometric_attacks"])
        self.assertTrue(cases["Nxf6+"]["occupant_left"])

    def test_terminal_and_offline(self):
        data=analyze("f3 e5","g4",next_move="b1c3",after="Qh4#")
        self.assertEqual(data["availability"]["terminal_replies"],1)
        self.assertIn("estimates_unavailable",data)
        with patch("ask.Engine",side_effect=FileNotFoundError):
            data=analyze("e4 e5","Nf3",instead="Nc3")
        self.assertIn("estimates_unavailable",data)
        self.assertIn("availability",data)
        self.assertNotIn("estimates",data)

    def test_correction_and_invalidity(self):
        with self.assertRaises(ValueError):query("e4 e5","Nf3",instead="Ne2")
        with self.assertRaises(ValueError):query("e4 e5","Nf3",instead="Qh5")
        with self.assertRaises(ValueError):query("e4 e5","Nf3",hold="f3",backup="e5")
        with self.assertRaises(ValueError):query("e4 e5","--",hold="g1")
        heard,b,goals=query("e4 e5","Nf3",instead="Nc3")
        self.assertEqual(goals["next"].kind,"develop")
        self.assertEqual(heard["immediate_alternative"]["san"],"Nc3")


if __name__=="__main__":
    unittest.main()
