"""Offline regression tests. No credentials, human logs, engines or model downloads needed."""

import json, os, random, tempfile, unittest
from pathlib import Path
import chess
from coach import (
    Event,
    Memory,
    PRIOR,
    TTL,
    assess_display,
    challenge,
    predictions,
    probability,
    prompt,
)
from positions import ROOT, KINDS, game_witness, load, twin
from simulate import policy

ROWS = load()
TEST = [t for t in ROWS if t.split == "test"]
POOL = [t for t in ROWS if t.split == "pool"]


def scripted():
    m = Memory(ROWS)
    rng = random.Random(25)
    m.record(Event(0, "claim", "miss_pin", True))
    for _ in range(8):
        t = m.ask(0, rng)
        m.record(Event(0, "before", t.id, policy("old_flag", t)))
    return m, rng


def experiment():
    m, rng = scripted()
    m.follow_up(0, lambda t, show: policy("old_flag", t, show), rng, True)
    return m, rng


class ChessChecks(unittest.TestCase):
    def test_roles_and_legal_witnesses(self):
        self.assertEqual(len(ROWS), 240)
        self.assertEqual(len({r.id for r in ROWS}), len(ROWS))
        for kind in KINDS:
            self.assertEqual(sum(t.kind == kind for t in TEST), 16)
            self.assertEqual(sum(t.kind == kind for t in POOL), 24)
        for t in ROWS:
            board = chess.Board(t.fen)
            self.assertTrue(board.is_valid())
            board.push_uci(t.move)
            self.assertEqual(board.fen(), t.post)
            proposed = chess.Move.from_uci(t.reply)
            self.assertTrue(board.is_pseudo_legal(proposed))
            self.assertEqual(t.yes, proposed in board.legal_moves)
            self.assertNotIn("#", prompt(t))
            self.assertNotIn("+", prompt(t))
            self.assertEqual(policy("legal", t), t.yes)
            self.assertEqual(policy("old_flag", t), policy("sticky", t))

    def test_twin_and_claim(self):
        a, m, c = twin(True)
        b, n, d = twin(False)
        self.assertEqual(m, n)
        self.assertTrue(c.is_checkmate())
        self.assertTrue(d.is_legal(chess.Move.from_uci("e7d6")))
        self.assertFalse(c.is_legal(chess.Move.from_uci("e7d6")))
        private = game_witness((ROOT / "twin.pgn").read_text(), True)
        self.assertEqual(private.move, m.uci())
        self.assertFalse(private.yes)
        with self.assertRaises(ValueError):
            Memory(ROWS).record(Event(0, "before", private.id, True))

    def test_game_partition(self):
        data = json.loads((ROOT / "forecasts.json").read_text())
        forecast = data["responses"]
        ids = {r["game"] for r in forecast}
        self.assertEqual(len(ids), 2424)
        self.assertFalse(ids.intersection(t.game for t in ROWS))
        self.assertEqual(sum(r["split"] == "test" for r in forecast), 971)

    def test_law_and_distinct_signatures(self):
        self.assertEqual(len(set(zip(*[predictions(t) for t in POOL]))), 9)
        self.assertTrue(all(0 < probability(PRIOR, predictions(t)) < 1 for t in TEST))
        self.assertAlmostEqual(sum(PRIOR), 1.0)


class MemoryChecks(unittest.TestCase):
    def test_contamination(self):
        m = Memory(ROWS)
        for t, mode in zip(POOL, ("choice", "after", "skip", "visual", "verify", "imagine")):
            m.record(Event(0, mode, t.id, True))
        self.assertEqual(m.belief(0), PRIOR)
        self.assertFalse(m.finding(0))
        with self.assertRaises(ValueError):
            m.record(Event(0, "before", POOL[0].id, True))

    def test_claim(self):
        m = Memory(ROWS)
        e = Event(0, "claim", "miss_pin", True)
        m.record(e)
        once = m.belief(0)
        for _ in range(20):
            m.record(e)
        self.assertEqual(m.belief(0), once)
        self.assertEqual(m.belief(0, claims="ignore"), PRIOR)
        self.assertIsNone(m.finding(0))
        self.assertLess(m.belief(21)[4], once[4])
        m.forget("miss_pin")
        self.assertEqual(m.belief(0), PRIOR)
        for bad in (
            Event(0, "claim", "private free text", True),
            Event(0, "before", "rare private FEN", False),
            Event(-1, "before", POOL[1].id, True),
            Event(0, "before", POOL[1].id, 1),
        ):
            with self.assertRaises(ValueError):
                m.record(bad)

    def test_challenge(self):
        m, r = scripted()
        self.assertTrue(m.candidate(0))
        self.assertIsNone(m.finding(0))
        before = m.belief(0)
        m.follow_up(0, lambda t, show: policy("old_flag", t), r)
        self.assertEqual(m.finding(0)["matches"], 8)
        self.assertEqual(before, m.belief(0))
        m.forget(next(e.item for e in m.events if e.mode == "verify"))
        self.assertIsNone(m.finding(0))
        m, r = scripted()
        m.follow_up(0, lambda t, show: t.yes, r, True)
        self.assertIsNone(m.finding(0))
        self.assertIsNone(m.effect(0))

    def test_intervention(self):
        m, r = experiment()
        self.assertTrue(m.effect(0)["recommend"])
        self.assertEqual(m.effect(0)["lift"], 1)
        m2, r = scripted()
        m2.follow_up(0, lambda t, show: policy("sticky", t, show), r, True)
        self.assertEqual(m2.effect(0)["lift"], 0)
        self.assertFalse(m2.effect(0)["recommend"])
        self.assertEqual(m.belief(0), m2.belief(0))
        self.assertAlmostEqual(assess_display([1] * 8)["p"], 1 / 256)
        self.assertFalse(assess_display([1] * 4 + [0] * 4)["recommend"])
        self.assertFalse(assess_display([1, -1] * 4)["recommend"])
        m.forget(next(e.item for e in m.events if e.mode == "visual"))
        self.assertIsNone(m.effect(0))

    def test_delayed(self):
        m, r = experiment()
        reply = lambda t, show: t.yes
        self.assertIsNone(m.transfer(6, reply, r))
        self.assertEqual(m.transfer(7, reply, r), 8)
        self.assertIsNone(m.finding(7))
        self.assertIsNone(m.transfer(8, reply, r))
        items = [e.item for e in m.events if e.mode != "claim"]
        self.assertEqual(len(set(items)), len(items))
        self.assertEqual(len(items), 40)

    def test_real_file_revocation_and_expiry(self):
        m, r = experiment()
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "local.json"
            p2 = Path(tmp) / "other.json"
            m.save(p)
            encoded = p.read_text()
            self.assertNotIn("fen", encoded)
            self.assertNotIn("Chigorin", encoded)
            self.assertNotIn("old_weight", encoded)
            self.assertTrue(
                all(set(e) == {"day", "mode", "item", "value"} for e in json.loads(encoded))
            )
            if os.name == "posix":
                self.assertEqual(os.stat(p).st_mode & 0o777, 0o600)
            self.assertEqual(Memory.read(ROWS, p2, 0).belief(0), PRIOR)
            recovered = Memory.read(ROWS, p, 0)
            self.assertEqual(recovered.events, m.events)
            self.assertEqual(recovered.finding(0), m.finding(0))
            erased = next(e.item for e in m.events if e.mode == "verify")
            recovered.forget(erased)
            recovered.save(p)
            self.assertNotIn(erased, p.read_text())
            self.assertIsNone(Memory.read(ROWS, p, 0).finding(0))
            expired = Memory.read(ROWS, p, TTL)
            self.assertEqual(expired.belief(TTL), PRIOR)
            self.assertEqual(p.read_text(), "[]")
            self.assertFalse(p2.exists())


if __name__ == "__main__":
    unittest.main()
