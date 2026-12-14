"""A reversible forecast example. Only synthetic legal boards and mock priors."""
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
import secrets
import chess
from vault import Vault, Moment, Grant, Denied, Conflict, compact

EXTRA = """
CREATE TABLE IF NOT EXISTS choices(
    ref TEXT PRIMARY KEY REFERENCES moments(ref) ON DELETE CASCADE,
    side INTEGER NOT NULL,
    turn INTEGER NOT NULL,
    played TEXT NOT NULL,
    history_digest BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS legal_priors(
    ref TEXT REFERENCES choices(ref) ON DELETE CASCADE,
    model_stamp TEXT NOT NULL,
    legal_distribution TEXT NOT NULL,
    PRIMARY KEY(ref, model_stamp)
);
CREATE INDEX IF NOT EXISTS context ON choices(side,turn);
"""


def digest(board):
    if board.root().fen() != chess.STARTING_FEN or board.chess960:
        raise ValueError("This example supports only complete standard game prefixes")
    return sha256(" ".join(m.uci() for m in board.move_stack).encode()).digest()


def check(board, distribution):
    legal = {m.uci() for m in board.legal_moves}
    if legal != set(distribution) or not legal:
        raise ValueError("Incomplete or illegal policy")
    if min(distribution.values()) < 0 or not math.isclose(math.fsum(distribution.values()), 1, abs_tol=1e-6):
        raise ValueError("Invalid policy mass")


class Ledger:
    def __init__(self, vault):
        self.vault = vault
        self.db = vault.c
        self.db.executescript(EXTRA)

    def attach(self, ref, board, played, model, probabilities, revision, trusted=False):
        if not trusted:
            raise Denied("verified analysis needed")
        check(board, probabilities)
        if played not in probabilities:
            raise ValueError("Illegal observed action")
        source = (ref, int(board.turn), board.fullmove_number, played, digest(board))
        data = compact(probabilities)
        def write():
            previous = self.db.execute("SELECT * FROM choices WHERE ref=?", (ref,)).fetchone()
            if previous is None:
                self.db.execute("INSERT INTO choices VALUES(?,?,?,?,?)", source)
            elif tuple(previous) != source:
                raise Conflict("different history or observed choice")
            old = self.db.execute("SELECT legal_distribution FROM legal_priors WHERE ref=? AND model_stamp=?",
                                  (ref, model)).fetchone()
            if old and old[0] != data:
                raise Conflict("same version has a different distribution")
            if old:
                return False
            self.db.execute("INSERT INTO legal_priors VALUES(?,?,?)", (ref, model, data))
            return True
        return self.vault.mutate(revision, write)

    def forecast(self, board, model, baseline, grant, now):
        if grant.view != "desktop":
            raise Denied("private desktop only")
        check(board, baseline)
        with self.db:
            self.db.execute("BEGIN")
            state = self.vault.gate(grant, now)
            if state["paused"]:
                raise Denied("player paused coaching")
            rows = list(self.db.execute("""
                SELECT c.played,p.legal_distribution FROM choices c
                JOIN moments m ON c.ref=m.ref
                LEFT JOIN legal_priors p ON c.ref=p.ref AND p.model_stamp=?
                WHERE c.side=? AND c.turn=? AND m.source='game' AND m.shared=1
                  AND m.unprompted=1 AND m.verified=1 ORDER BY c.ref
            """, (model, int(board.turn), board.fullmove_number)))
        if any(row["legal_distribution"] is None for row in rows):
            return {"status": "refresh_required", "probability": baseline}
        observed, expected = Counter(), Counter()
        for row in rows:
            observed[row["played"]] += 1
            expected.update(json.loads(row["legal_distribution"]))
        q = {m: v * (observed[m]+1)/(expected[m]+1) for m,v in baseline.items()}
        mass = math.fsum(q.values())
        self.vault.gate(grant, now)
        return {"status": "candidate", "prior_games": len(rows), "observed": observed,
                "expected": expected, "probability": {m:v/mass for m,v in q.items()}}


def board(line):
    b = chess.Board()
    for token in line.split():
        b.push_san(token)
    return b


def mock(b, values):
    legal = {m.uci() for m in b.legal_moves}
    assert set(values) <= legal
    rest = (1 - math.fsum(values.values()))/(len(legal)-len(values))
    return {m: values.get(m, rest) for m in sorted(legal)}


def demonstration():
    a = board("Nf3 d5 g3 Nc6 Bg2 e5")
    b = board("Nf3 Nf6 g3 g6 Bg2 Bg7")
    q = board("Nf3 e6 g3 d5 Bg2 c5")
    pa = mock(a, {"e1g1": .7, "d2d4": .2})
    pb = mock(b, {"e1g1": .2, "d2d4": .7})
    prior = mock(q, {"e1g1": .55, "d2d4": .3})
    v = Vault(":memory:", "A", secrets.token_bytes(32))
    ledger = Ledger(v)
    v.ingest([Moment("a", 1), Moment("b", 2)], v.revision, trusted=True)
    ledger.attach("a", a, "d2d4", "v1", pa, v.revision, trusted=True)
    ledger.attach("b", b, "d2d4", "v1", pb, v.revision, trusted=True)

    def query(model="v1"):
        grant = Grant("A", v.revision, 99)
        return ledger.forecast(q, model, prior, grant, 1)

    old = query()
    assert old["observed"]["e1g1"] == 0 and math.isclose(old["expected"]["e1g1"], .9)
    v.report("b", "saw_it", "Fictional personal explanation.", v.revision, user=True)
    assert query() == old
    ledger.attach("b", b, "d2d4", "v2", pb, v.revision, trusted=True)
    assert query("v2") == {"status": "refresh_required", "probability": prior}
    v.withdraw("a", v.revision, user=True)
    new = query()
    assert new == query("v2")
    assert new["observed"]["e1g1"] == 0 and new["expected"]["e1g1"] == .2
    assert new["prior_games"] == 1
    assert v.c.execute("SELECT count(*) FROM legal_priors WHERE ref='a'").fetchone()[0] == 0
    assert not math.isclose(old["probability"]["e1g1"], new["probability"]["e1g1"])
    v.withdraw("b", v.revision, user=True)
    reset = query()
    assert reset["prior_games"] == 0
    assert all(math.isclose(prior[m], reset["probability"][m]) for m in prior)
    v.close()
    return {"synthetic": True, "prior_sources": [2,1,0],
            "observed_castles": [0,0,0],
            "expected_castles": [.9,.2,0],
            "forecast_castle": [round(state["probability"]["e1g1"], 6) for state in (old,new,reset)],
            "explanation_edit_keeps_choice": True,
            "mixed_model_falls_back": True, "withdrawals_return_to_baseline": True}


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("residual-results.json"))
    args = parser.parse_args()
    d = demonstration()
    text = json.dumps(d, indent=2) + "\n"
    print(text)
    args.out.write_text(text)
