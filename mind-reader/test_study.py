"""Run python -m unittest -v test_study. No external service, engine or corpus required."""

import contextlib, io, json, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import chess, chess.pgn
import coach
from repair import BLACK, WHITE, PIN, STUDIES, board, forecast, repair, witness, takers, pgn, decode
from quality import allows_mate_in_one


class Unshuffled:
    def shuffle(self, items):
        pass


def dialogue(function, *answers):
    out = io.StringIO()
    with patch("builtins.input", side_effect=answers), contextlib.redirect_stdout(out):
        result = function()
    return result, out.getvalue()


class Rules(unittest.TestCase):
    def test_legal_prefix_preserves_impossible_escape(self):
        start = board(BLACK)
        for line in ["Bxf7+ Ke7 Nd5 Kd7", "6.Bxf7+ Ke7 7.Nd5 ...Kd7", "c4f7 e8e7 c3d5 e7d7"]:
            b, m, tail = forecast(start, line)
            self.assertTrue(b.is_checkmate())
            self.assertEqual(m.uci(), "e7d7")
            self.assertEqual(witness(b, m), {"legal": False, "king": "d7", "attackers": ["e5"]})
            self.assertEqual(tail, [])
        self.assertEqual(len(start.move_stack), 10)

    def test_invalid_does_not_mutate_board(self):
        b = board(BLACK)
        for text in ["--", "0000", "Bxf7 Ke7 Nd5# Kd7", "anything"]:
            with self.assertRaises(ValueError):
                forecast(b, text)
        self.assertEqual(len(b.move_stack), 10)

    def test_pinned_knight_can_deny_a_king_square(self):
        b = chess.Board("4k3/8/8/4n3/8/5K2/8/4R3 w - - 0 1")
        self.assertTrue(b.is_valid() and b.is_pinned(chess.BLACK, chess.E5))
        self.assertEqual(witness(b, chess.Move.from_uci("f3g4"))["attackers"], ["e5"])

    def test_pinned_knight_cannot_take_a_queen(self):
        b = board(PIN.replace("Qe2", "Re1"))
        self.assertTrue(b.is_attacked_by(chess.BLACK, chess.G4))
        self.assertEqual(takers(b, chess.G4), [])
        self.assertEqual(witness(b, decode(b, "Nxg4"))["attackers"], ["e1"])

    def test_pinned_slider_can_move_along_pin(self):
        b = chess.Board("4k3/8/8/4r3/4Q3/8/8/4R1K1 b - - 0 1")
        self.assertTrue(b.is_valid() and b.is_pinned(chess.BLACK, chess.E5))
        self.assertTrue(witness(b, chess.Move.from_uci("e5e4"))["legal"])

    def test_king_must_vacate_origin_before_testing_attacks(self):
        b = chess.Board("4k3/8/8/8/8/8/4K3/4r3 w - - 0 1")
        self.assertTrue(b.is_valid())
        self.assertFalse(b.is_attacked_by(chess.BLACK, chess.E3))
        self.assertEqual(witness(b, chess.Move.from_uci("e2e3"))["attackers"], ["e1"])

    def test_en_passant_can_uncover_check(self):
        b = chess.Board("8/8/8/r4pPK/8/8/8/4k3 w - f6 0 1")
        self.assertTrue(b.is_valid())
        self.assertEqual(witness(b, chess.Move.from_uci("g5f6"))["attackers"], ["a5"])

    def test_conditionally_valid_trap(self):
        self.assertTrue(board(WHITE + " Bxd1 Bxf7 Ke7 Nd5").is_checkmate())
        self.assertEqual(takers(board(WHITE + " dxe5 Qxg4"), chess.G4), [])
        self.assertEqual([m.uci() for m in takers(board(WHITE + " Nxe5 Qxg4"), chess.G4)], ["e5g4"])

    def test_legal_is_not_safe(self):
        b = chess.Board("r1b3k1/pp4p1/2P3qp/2b4P/8/2B5/P3BK2/1R1Q3R w - - 1 22")
        self.assertTrue(b.is_valid())
        self.assertTrue(allows_mate_in_one(b, decode(b, "Kf3")))
        self.assertFalse(allows_mate_in_one(b, decode(b, "Ke1")))
        b.push_san("Kf3")
        b.push_san("Qg4")
        self.assertTrue(b.is_checkmate())


class Repairs(unittest.TestCase):
    def test_exact_filter_beats_legality(self):
        counts, candidates = repair(STUDIES[0])
        self.assertEqual((counts["truth_flipped"], counts["comparable"]), (4, 1))
        _, b, d = candidates[0]
        self.assertEqual(d["now"], "Ng5")
        self.assertFalse(d["same_material"])
        self.assertEqual([b.san(m) for m in b.legal_moves], ["Kd7"])

    def test_equal_material_control(self):
        _, b, d = repair(STUDIES[1])[1][0]
        self.assertTrue(d["same_material"])
        self.assertEqual(d["changed_squares"], ["e5", "g5"])

    def test_rebinding_essential_to_pin_pair(self):
        s = STUDIES[3]
        self.assertEqual(repair(s, False)[1], [])
        _, b, d = repair(s)[1][0]
        self.assertEqual(d["rebound"], [{"ply": 17, "from": "e2g4", "to": "d1g4"}])
        self.assertEqual(d["changed_squares"], ["e1", "f1"])
        self.assertEqual(b.fen(), board(PIN.replace("Qe2", "Re1")).fen())

    def test_pgn_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "cases.pgn"
            pgn(f)
            with f.open() as stream:
                parsed = []
                while (g := chess.pgn.read_game(stream)) is not None:
                    self.assertFalse(g.errors)
                    parsed.append(g.end().board())
            self.assertEqual(len(parsed), 12)
            for i, s in enumerate(STUDIES):
                self.assertEqual(parsed[2 * i].fen(), board(s.source).fen())
                self.assertNotEqual(s.answer(parsed[2 * i]), s.answer(parsed[2 * i + 1]))


class Learning(unittest.TestCase):
    def black(self):
        return dialogue(
            lambda: coach.exercise("black"), "Bxf7+ Ke7 Nd5 Kd7", "yes", "d5 e5 e5", "Kd7"
        )[0]

    def white(self):
        return dialogue(
            lambda: coach.exercise("white"), "Bxd1 Bxf7+ Ke7 Nd5# | Nxe5 Qxg4", "y", "Nxg4", "no"
        )[0]

    def test_two_cases(self):
        for d in [self.black(), self.white()]:
            self.assertEqual(
                (d["after_prompt"], d["contrast"], d["return_trial"]),
                ("retrieved", "matched", None),
            )

    def test_no_recall_no_inference(self):
        d, out = dialogue(lambda: coach.exercise("black"), "?", "n")
        self.assertIsNone(d)
        self.assertIn("without making any claim", out)

    def test_demo_after_no_recall_has_no_note(self):
        data, out = dialogue(lambda: coach.exercise("black"), "?", "y", "d5 e5 e5", "Kd7")
        self.assertIsNone(data)
        self.assertIn("Try 6.Bxf7+", out)
        self.assertIn("Practice only", out)

    def test_denial_no_inference(self):
        d, out = dialogue(lambda: coach.exercise("white"), "Nxe5 Qxg4", "n", "n")
        self.assertIsNone(d)
        self.assertIn("drop that reading", out)

    def test_correct_conditional_no_inference(self):
        d, out = dialogue(lambda: coach.exercise("white"), "dxe5 Qxg4", "n")
        self.assertIsNone(d)
        self.assertIn("pawn recaptures", out)

    def test_contradiction_beats_fit(self):
        d, _ = dialogue(lambda: coach.exercise("white"), "Nxe5 Qxg4 | Nxe5 Qxg4 Nxg4 d4", "n")
        self.assertIsNone(d)

    def test_skips_do_not_become_errors(self):
        d, _ = dialogue(lambda: coach.exercise("black"), "Bxf7 Ke7 Nd5 Kd7", "y", "?", "?")
        self.assertEqual((d["after_prompt"], d["contrast"]), ("skipped", "skipped"))
        dialogue(lambda: coach.review(d, Unshuffled()), "?", "?")
        self.assertEqual(d["return_trial"]["first"], "skipped")
        self.assertEqual(d["return_trial"]["second"], "skipped")

    def test_no_repeated_credit(self):
        d = self.black()
        dialogue(lambda: coach.review(d, Unshuffled()), "mate", "Kh7")
        self.assertEqual(d["return_trial"]["first"], "matched")
        self.assertEqual(d["return_trial"]["second"], "matched")
        result, _ = dialogue(lambda: coach.review(d, Unshuffled()))
        self.assertFalse(result)

    def test_prompt_chosen_by_previous_response(self):
        d = self.white()
        dialogue(lambda: coach.review(d, Unshuffled()), "no", "no", "Nxg4")
        self.assertEqual(d["return_trial"]["cue"], "retrieved")
        e, _ = dialogue(lambda: coach.exercise("white"), "Nxe5 Qxg4", "y", "a6", "no")
        dialogue(lambda: coach.review(e, Unshuffled()), "no", "no")
        self.assertEqual(e["return_trial"]["cue"], "shown")

    def test_local_note_roundtrip(self):
        d = self.black()
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "note.json"
            coach.write_new(path, d)
            self.assertEqual(coach.read_note(path), d)
            self.assertFalse(path.stat().st_mode & 0o077)
            with self.assertRaises(FileExistsError):
                coach.write_new(path, d)
            self.assertNotIn("Kd7", path.read_text())
            path.write_text(json.dumps({**d, "chat": "unexpected"}))
            with self.assertRaises(ValueError):
                coach.read_note(path)

    def test_review_and_forget(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "note.json"
            coach.write_new(path, self.white())
            with patch.object(sys, "argv", ["coach.py", "review", "--note", str(path)]):
                dialogue(coach.main, "?", "?", "y")
            self.assertEqual(coach.read_note(path)["return_trial"]["first"], "skipped")
            with patch.object(sys, "argv", ["coach.py", "forget", "--note", str(path)]):
                dialogue(coach.main, "n")
                self.assertTrue(path.exists())
                dialogue(coach.main, "y")
                self.assertFalse(path.exists())


class Evidence(unittest.TestCase):
    def test_archived_positions(self):
        path = Path(__file__).resolve().parent
        top = []
        for n in [100000, 400000]:
            data = json.loads((path / f"quality-{n}.json").read_text())
            first = set()
            attempts = 0
            quick_mates = 0
            for dataset, record in data["datasets"].items():
                for i, trial in enumerate(record["inspected"]):
                    b = chess.Board(trial["study"])
                    source = chess.Board(trial["original"])
                    m = chess.Move.from_uci(trial["proposal"])
                    self.assertTrue(b.is_valid() and source.is_valid())
                    self.assertFalse(source.is_legal(m))
                    self.assertEqual(set(b.legal_moves), set(source.legal_moves) | {m})
                    self.assertEqual(b.checkers(), source.checkers())
                    self.assertEqual(b.castling_rights, source.castling_rights)
                    self.assertEqual(b.ep_square, source.ep_square)
                    self.assertEqual((source.occupied ^ b.occupied).bit_count(), 2)
                    if trial["best"] == trial["proposal_result"]:
                        first.add((dataset, i))
                    if allows_mate_in_one(b, m):
                        self.assertTrue(any(not allows_mate_in_one(b, x) for x in b.legal_moves))
                        quick_mates += 1
                    attempts += 1
            self.assertEqual((attempts, quick_mates), (99, 4))
            self.assertEqual(len(first), data["all"]["engine_first"])
            top.append(first)
        self.assertEqual((len(top[0]), len(top[1]), len(top[0] & top[1])), (27, 26, 21))


if __name__ == "__main__":
    unittest.main()
