"""Measure candidate moves with no access to the played action or result."""

from __future__ import annotations

import argparse
import hashlib
import json
import time

import chess
import numpy as np

from exact import VALUES, material, mates
from history import load, replay
from ideas import PLAN_FILE, context, parse_plans, predicates

PLANS = parse_plans(PLAN_FILE.read_text())
CORE = (
    "rated",
    "bullet",
    "blitz",
    "ply",
    "material",
    "men",
    "legal",
    "fail_rate",
    "threat_count",
    "threat_capture",
    "threat_distance",
    "landing_distance",
    "threat_queen",
    "threat_knight",
    "king_rank",
    "back_row",
    "king_moves",
    "checks",
    "check_defenses",
    "capture_defenses",
    "captures",
    "recaptures",
    "prev_capture",
    "moved_queen",
    "max_capture",
    "max_safe_capture",
    "max_unsafe_capture",
    "can_mate",
    "safe_king_moves",
    "unsafe_king_moves",
    "can_take_attacker",
    "can_trade",
    "take_back_loss",
    "capture_loss",
)
ADDED = (
    "stationary",
    "same_piece",
    "same_piece_loss",
    "standing",
    "standing_loss",
    "fresh",
    "fresh_loss",
    "queen_flight",
    "queen_flight_loss",
    "exposed",
    "exposed_loss",
)
BASE_MOVE = (
    "fail",
    "check",
    "mates",
    "capture",
    "capture_value",
    "capture_pawn",
    "promotion",
    "take_back",
    "takes_last",
    "attacked",
    "attacked_after",
    "defended_after",
    "wins_material",
    "sacrifice",
    "trade",
    "bishop",
    "knight",
    "rook",
    "queen",
    "king",
    "castle",
    "pawn",
    "forward",
    "range",
    "center",
    "takes_mating_piece",
    "fail_if_elite",
    "fail_if_bullet",
    "fail_if_blitz",
    "fail_if_late",
)
EXTRA_MOVE = (
    "same_piece",
    "standing",
    "fresh",
    "valuable",
    "stationary_fail",
    "stationary_check",
    "exposed",
)
IDEA_MOVE = tuple(f"H{k + 1}" for k in range(len(PLANS)))
NOISE = tuple(f"F{k + 1}" for k in range(len(PLANS)))
FORECAST = BASE_MOVE + EXTRA_MOVE + IDEA_MOVE + NOISE
NAMES = CORE + ADDED + tuple(f"{h}_{v}" for h in IDEA_MOVE + NOISE for v in ("n", "risk"))
FROZEN = hashlib.sha256(PLAN_FILE.read_bytes()).hexdigest()


def center(s):
    f, r = chess.square_file(s), chess.square_rank(s)
    return int(f in (2, 3, 4, 5) and r in (2, 3, 4, 5))


def describe(b: chess.Board, rating: int, speed: str):
    """No played move, player identifier, result or game order enters this function."""
    c = context(b)
    if not c.threats:
        raise ValueError("Position is outside the studied family")
    opp = not b.turn
    king = b.king(b.turn)
    who = {m.from_square for m in c.threats}
    source = [b.piece_type_at(s) for s in who]
    danger = any(b.piece_at(m.to_square) for m in c.threats)
    pos = [
        rating,
        speed == "u",
        speed == "b",
        b.ply(),
        material(b, b.turn),
        b.occupied.bit_count(),
        0,
        0,
        len(c.threats),
        danger,
        min(chess.square_distance(king, s) for s in who),
        min(chess.square_distance(king, m.to_square) for m in c.threats),
        chess.QUEEN in source,
        chess.KNIGHT in source,
        chess.square_rank(king),
        chess.square_rank(king) == (0 if b.turn else 7),
    ]
    moves = list(b.legal_moves)
    choices = []
    for m in moves:
        src, dst = m.from_square, m.to_square
        t = b.piece_type_at(src)
        value = VALUES[b.piece_type_at(dst) or 0] if not b.is_en_passant(m) else 1
        castle = b.is_castling(m)
        b.push(m)
        replies = mates(b, first=True)
        check = b.is_check()
        wins = check and b.is_checkmate()
        attacked = b.is_attacked_by(opp, dst)
        defended = b.is_attacked_by(not opp, dst)
        b.pop()
        fail = int(bool(replies))
        p = predicates(c, m, check)
        cap = p["capture"]
        a = [
            fail,
            check,
            wins,
            cap,
            value,
            value == 1,
            bool(m.promotion),
            p["take_back"],
            cap and dst == c.previous.to_square,
            p["in_danger"],
            attacked,
            defended,
            cap and (value > VALUES[t] or not attacked),
            attacked and not defended and value < VALUES[t],
            cap and value == VALUES[t],
            t == chess.BISHOP,
            t == chess.KNIGHT,
            t == chess.ROOK,
            t == chess.QUEEN,
            t == chess.KING,
            castle,
            t == chess.PAWN,
            (chess.square_rank(dst) - chess.square_rank(src)) * (1 if b.turn else -1),
            chess.square_distance(src, dst),
            center(dst),
            dst in who,
            fail * (rating - 1500) / 400,
            fail * (speed == "u"),
            fail * (speed == "b"),
            fail * (b.ply() > 55),
        ]
        extra = [
            p["same_piece"],
            p["standing_capture"],
            p["fresh"],
            p["valuable"],
            fail * c.stationary,
            check * c.stationary,
            p["exposed_capture"],
        ]
        hp = [int(plan.match(p)) for plan in PLANS]
        # Deterministic placebo flags unrelated to board semantics. Same feature count.
        bits = hashlib.blake2s(
            (m.uci() + str(b.ply()) + str(b.occupied)).encode(), digest_size=6
        ).digest()
        foil = [int(k < th) for k, th in zip(bits, (8, 3, 2, 4, 16, 2))]
        choices.append(a + extra + hp + foil)
    X = np.asarray(choices, dtype=np.float32)
    assert X.shape == (len(moves), len(FORECAST))
    col = {key: X[:, j] for j, key in enumerate(FORECAST)}
    fail = col["fail"]
    ok = 1 - fail
    pos[6] = len(moves)
    pos[7] = fail.mean()
    pos.extend(
        [
            col["king"].sum(),
            col["check"].sum(),
            col["check"] @ ok,
            col["capture"] @ ok,
            col["capture"].sum(),
            col["take_back"].sum(),
            c.recapture_square is not None,
            b.piece_type_at(c.previous.to_square) == chess.QUEEN,
            col["capture_value"].max(),
            (col["capture_value"] * ok).max(),
            (col["capture_value"] * fail).max(),
            col["mates"].max(),
            col["king"] @ ok,
            col["king"] @ fail,
            col["takes_mating_piece"].max(),
            col["trade"].max(),
            col["take_back"] @ fail,
            col["capture"] @ fail,
        ]
    )
    assert len(pos) == len(CORE)
    pos.append(c.stationary)
    for flag in (
        col["same_piece"],
        col["standing"],
        col["fresh"],
        col["queen"] * col["attacked"],
        col["exposed"],
    ):
        pos.extend([flag.sum(), flag @ fail])
    assert len(pos) == len(CORE) + len(ADDED)
    for k in IDEA_MOVE + NOISE:
        pos.extend([col[k].sum(), col[k] @ fail])
    assert len(pos) == len(NAMES)
    return np.asarray(pos, dtype=np.float32), X, moves


def build(path):
    rows = load(path)
    positions = []
    # Store 0/1 features compactly. Rating coefficient is restored on load.
    batches = []
    chosen = []
    offset = [0]
    meta = []
    start = time.perf_counter()
    for j, r in enumerate(rows):
        b = replay(r)
        pos, choices, moves = describe(b, r["e"], r["s"])
        played = moves.index(chess.Move.from_uci(r["m"]))
        assert len(moves) == r["n"] and int(choices[:, 0].sum()) == r["f"]
        assert int(choices[played, 0]) == r["y"]
        positions.append(pos)
        choices[:, BASE_MOVE.index("fail_if_elite")] = 0
        batches.append(choices.astype(np.int8))
        chosen.append(offset[-1] + played)
        offset.append(offset[-1] + len(moves))
        meta.append([r[k] for k in ("p", "g", "d", "y")])
        if (j + 1) % 3000 == 0:
            print(f"{j + 1} rows in {time.perf_counter() - start:.1f}s", flush=True)
    return dict(
        meta=np.asarray(meta, dtype=np.int32),
        x=np.asarray(positions),
        z=np.concatenate(batches),
        ix=np.asarray(chosen),
        offset=np.asarray(offset),
        hash=np.asarray(FROZEN),
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("input")
    ap.add_argument("output")
    args = ap.parse_args()
    t = time.perf_counter()
    db = build(args.input)
    np.savez_compressed(args.output, **db)
    print(
        json.dumps(
            dict(
                rows=len(db["x"]),
                candidates=len(db["z"]),
                seconds=round(time.perf_counter() - t, 2),
            )
        )
    )
