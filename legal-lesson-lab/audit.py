"""Check legal checking moves against exhaustive python-chess enumeration."""

from __future__ import annotations

import argparse
import json
import random
import time

import chess

from exact import mates, possible_checks, slow_mates, threat_if_idle
from history import load, replay

TRICKY = (
    "5k2/8/8/8/8/8/8/4K2R w K - 0 1",  # Castling check
    "8/8/8/R2pP2k/8/8/8/4K3 w - d6 0 2",  # En passant discovery
    "7k/5P2/8/8/8/8/8/5K2 w - - 0 1",  # Promotion
    "6k1/8/6B1/8/8/8/8/4K1R1 w - - 0 1",  # Discovered check
    "8/8/8/3k4/8/8/4P3/K7 w - - 0 1",  # Double pawn push
    "7k/5P2/6K1/8/8/8/8/8 w - - 0 1",  # Promotion mate
    "4k3/8/8/8/8/8/4R3/4K3 b - - 0 1",  # Evasions
)


def verify(b):
    assert b.is_valid()
    old = b.fen()
    found = list(possible_checks(b))
    assert all(m in b.legal_moves for m in found)
    direct = {m for m in b.legal_moves if b.gives_check(m)}
    inferred = {m for m in found if b.gives_check(m)}
    assert direct == inferred, (b.fen(), direct, inferred)
    assert set(mates(b)) == set(slow_mates(b))
    if not b.is_check():
        scratch = b.copy(stack=False)
        scratch.push(chess.Move.null())
        assert set(threat_if_idle(b)) == set(slow_mates(scratch))
    assert old == b.fen()
    return len(direct)


def audit(path, count=250, seed=61):
    if not __debug__:
        raise RuntimeError("Run the audit with assertions enabled")
    rng = random.Random(seed)
    n = 0
    checks = 0
    t = time.perf_counter()
    for fen in TRICKY:
        for b in (chess.Board(fen), chess.Board(fen).mirror()):
            checks += verify(b)
            n += 1
    b = chess.Board()
    for _ in range(count):
        if b.is_game_over() or b.ply() > 180:
            b = chess.Board()
        b.push(rng.choice(list(b.legal_moves)))
        checks += verify(b)
        n += 1
    rows = load(path)
    selected = rng.sample(rows, min(count, len(rows)))
    for row in selected:
        b = replay(row)
        checks += verify(b)
        n += 1
        for mv in b.legal_moves:
            b.push(mv)
            checks += verify(b)
            n += 1
            b.pop()
    return dict(
        boards=n,
        legal_checks=checks,
        source_decisions=len(selected),
        seed=seed,
        seconds=round(time.perf_counter() - t, 2),
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("events")
    p.add_argument("--count", type=int, default=250)
    args = p.parse_args()
    print(json.dumps(audit(args.events, args.count), indent=2))
