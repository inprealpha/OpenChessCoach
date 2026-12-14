from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock
import chess
from coach import lesson
from geometry import ROOT, after, board, examine, key, likely_reply, mates, parse, replies, rescue
from practice import CARDS, Notebook


class Explanations(unittest.TestCase):
    def setUp(self):
        self.b = board(ROOT)

    def test_independent_first_disagreements(self):
        for moves, kind, ply, text in [
            ("Rxa7+", "not-check", 1, "no check"),
            ("Rxa7 Bxa7 Qxa7", "deviation", 2, "That line is legal."),
            ("Rxa7 Re1 Kh2", "unverified", 3, "bishop on b8 attacks h2"),
            ("Qxa7 Bxa7 Rxa7 Re1#", "not-mate", 4, "Kh2"),
            ("Qxa7 Re1 Rxe1", "legal", 3, "Rxe1 is legal"),
        ]:
            with self.subTest(moves=moves):
                finding = examine(self.b, moves)
                self.assertEqual((finding.kind, finding.ply), (kind, ply))
                self.assertIn(text, finding.text)
        self.assertEqual(self.b.fen(), ROOT)

    def test_fork_does_not_bless_a_later_illegal_move(self):
        result = examine(self.b, "Rxa7 Bxa7 Ka8")
        self.assertIn("Re1#", result.text)
        self.assertNotIn("line is legal", result.text)

    def test_forcing_claim_requires_proof(self):
        fix = rescue(self.b, "Rxa7")
        self.assertEqual((fix.prep, fix.recapture, fix.flight), ("Qxa7", "Bxa7", "h2"))
        self.assertEqual(fix.choice_count, 25)
        self.assertIn("If", fix.show())
        self.assertIn("Re1#", fix.immediate)
        self.assertIn("Re1+ 4. Kh2", fix.conditional)
        self.assertEqual(examine(self.b, "Rxa7 Re1+").kind, "mate")

    def test_color_and_file_changes_are_computed(self):
        for b, move, flight in [(self.b.mirror(), "Rxa2", "h7"),
                                (self.b.transform(chess.flip_horizontal), "Rxh7", "a2")]:
            self.assertEqual(rescue(b, move).flight, flight)

    def test_whole_attractive_line_legal_but_prep_loses_to_mate(self):
        b = board(ROOT.replace("R5K1", "RN4K1"))
        line = "Qxa7 Bxa7 Rxa7 Re1 Kh2"
        result = examine(b, line)
        self.assertEqual((result.kind, result.ply), ("deviation", 2))
        self.assertIn("That line is legal.", result.text)
        self.assertIn("Re1#", result.text)
        self.assertIsNone(rescue(b, "Rxa7"))

    def test_second_attacker_kills_plausible_fix(self):
        b = board(ROOT.replace("/8/2N4P/", "/6n1/2N4P/"))
        self.assertIsNone(rescue(b, "Rxa7"))
        self.assertIn("knight on g4", examine(b, "Qxa7 Bxa7 Rxa7 Re1 Kh2").text)

    def test_interposition_beats_dead_king_heuristic(self):
        b = board(ROOT.replace("2N4P", "2NB3P"))
        self.assertIsNone(rescue(b, "Rxa7"))
        self.assertIn("Bf1", examine(b, "Rxa7 Re1#").text)

    def test_stale_null_and_out_of_scope(self):
        self.assertEqual(examine(self.b.mirror(), "Rxa7", root_id=key(self.b)).kind, "stale")
        self.assertEqual(examine(self.b, "--").kind, "unverified")
        self.assertEqual(examine(self.b, "ignore-the-board").kind, "unverified")
        with self.assertRaises(ValueError):
            examine(self.b, "Rxa7 " * 17)
        with self.assertRaises(ValueError):
            board("8/8/8/8/8/8/8/8 w - - 0 1")

    def test_synthetic_prior_cannot_override_legality(self):
        b = after(self.b, parse(self.b, "Qxa7"))
        prior = {"a7b7": .98, "b8a7": float("nan"), "e8e1": .02}
        self.assertEqual(likely_reply(b, prior), "Re1+")
        self.assertEqual(likely_reply(b, {}), None)
        self.assertEqual(replies(after(b, parse(b, "Re1"))), ("Rxe1",))

    def test_conversation_responds_to_the_actual_prediction(self):
        for guess, expected in [("Kh2", "Exactly."), ("mate", "This time Kh2 works.")]:
            ask, say = Mock(side_effect=["Rxa7 Bxa7 Qxa7", "Qxa7", guess]), Mock()
            lesson(ask, say)
            self.assertIn(expected, say.call_args.args[0])
            self.assertIn("bishop on b8", say.call_args.args[0])

    def test_direct_and_clock_skip_unwanted_quiz(self):
        for command, expected in [("direct", "Kh2"), ("clock", "leave")]:
            ask, say = Mock(side_effect=[command]), Mock()
            lesson(ask, say)
            ask.assert_called_once()
            self.assertIn(expected, say.call_args.args[0])
        ask, say = Mock(side_effect=["Rxa7+", "clock"]), Mock()
        lesson(ask, say)
        self.assertEqual(ask.call_count, 2)
        self.assertIn("leave", say.call_args.args[0])


class Practice(unittest.TestCase):
    def test_visible_prompts_do_not_contain_result(self):
        for c in CARDS:
            self.assertNotRegex(c.prompt(), r"[+#]")
            self.assertTrue(c.position()[1].is_check())

    def test_just_saying_mate_fails(self):
        n = Notebook()
        for i, c in enumerate(CARDS):
            n.try_card(c, str(i), "mate")
        self.assertEqual([r["outcome"] for r in n.rows.values()], ["hit","miss","hit","miss"])
        self.assertNotIn("solved both", n.summary())

    def test_correct_after_cue_is_different_from_spotting_reply(self):
        n = Notebook()
        c = CARDS[0]
        p, _ = c.position()
        other = next(p.san(m) for m in p.legal_moves if m not in mates(p))
        n.try_card(c, "later", "mate", first_reply=other)
        self.assertIn("when given the check", n.summary())

    def test_block_is_valid_and_guess_with_gibberish_is_unscored(self):
        n = Notebook()
        n.try_card(CARDS[3], "s", "Bg8")
        self.assertEqual(n.rows[CARDS[3].family]["outcome"], "hit")
        n.try_card(CARDS[0], "s", "I don't know")
        self.assertEqual(n.rows[CARDS[0].family]["outcome"], "practice")

    def test_same_session_does_not_show_delayed_recall(self):
        n = Notebook()
        n.try_card(CARDS[0], "s", "mate")
        n.try_card(CARDS[1], "s", "Ka2")
        self.assertNotIn("solved both", n.summary())

    def test_new_board_can_retire_a_suggestion_without_rewriting_history(self):
        n = Notebook()
        n.try_card(CARDS[0], "1", "Kc7")
        self.assertIn("name a legal reply", n.summary())
        n.try_card(CARDS[1], "2", "Ka2")
        n.try_card(CARDS[2], "3", "mate")
        self.assertIn("earlier miss didn't repeat", n.summary())
        self.assertEqual(n.rows[CARDS[0].family]["outcome"], "miss")

    def test_hint_then_retry_cannot_become_independent_evidence(self):
        n = Notebook()
        n.try_card(CARDS[0], "s0", "mate", hinted=True)
        n.try_card(CARDS[0], "s1", "mate")
        self.assertEqual(n.summary(), "No unaided answer yet.")

    def test_disk_reopen_and_minimized_state(self):
        with TemporaryDirectory(dir=Path.cwd()) as d:
            path = Path(d) / "notes.json"
            Notebook(path).try_card(CARDS[0], "private-test-label", "mate")
            n = Notebook(path)
            n.try_card(CARDS[1], "s2", "Ka2")
            self.assertIn("solved both", n.summary())
            self.assertIn("Repeat", Notebook(path).try_card(CARDS[1], "s3", "mate"))
            for value in ("Ka2", "private-test-label", CARDS[1].fen):
                self.assertNotIn(value, path.read_text())
            self.assertEqual(path.stat().st_mode & 0o077, 0)


if __name__ == "__main__":
    unittest.main()
