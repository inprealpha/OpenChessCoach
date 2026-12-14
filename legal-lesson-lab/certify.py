"""Second-pass release checks at completed depths on compact paired studies."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import chess
import chess.engine

from engine import Engine, Reading
from exact import legal_uci, slow_mates
from siblings import FLOOR, GAP, PLAUSIBILITY, classify, same_check

DEPTHS = (12, 15)


def depth_read(engine, b, depth, m=None):
    info = engine.session.analyse(
        b.copy(stack=False),
        chess.engine.Limit(depth=depth),
        game=object(),
        root_moves=([m] if m else None),
    )
    if info.get("lowerbound") or info.get("upperbound") or info["depth"] != depth:
        raise ValueError("A completed depth was unavailable")
    score = info["score"].pov(b.turn)
    path = tuple(mv.uci() for mv in info["pv"][:6])
    rd = Reading(path[0], score.score(), score.mate(), path, info["depth"], info["nodes"], "")
    if m is not None and rd.move != m.uci():
        raise ValueError("Engine returned a different root move")
    return rd


def trace(case):
    """Replay every edge from the common ancestor before evaluating claims."""
    root = chess.Board(case["origin"])
    if not root.is_valid():
        raise ValueError("Invalid anchor")
    root.push(legal_uci(root, case["prior"]))
    if case["reply"] == case["sibling"]:
        raise ValueError("Both responses are identical")
    source = root.copy()
    source.push(legal_uci(source, case["reply"]))
    twin = root.copy()
    twin.push(legal_uci(twin, case["sibling"]))
    move = legal_uci(source, case["capture"])
    if not (
        source.is_capture(move)
        and move in twin.legal_moves
        and source.piece_at(move.to_square) == twin.piece_at(move.to_square)
    ):
        raise ValueError("The capture changed between examples")
    typ = classify(source, move)
    if typ is None or classify(twin, move) != typ:
        raise ValueError("The premise differs")
    bad = source.copy()
    bad.push(move)
    safe = twin.copy()
    safe.push(move)
    check = legal_uci(bad, case["mate"])
    if check not in slow_mates(bad):
        raise ValueError("The alleged finish is not mate")
    if slow_mates(safe):
        raise ValueError("The comparison still permits mate")
    if not same_check(root, bad, safe, check):
        raise ValueError("The checking action or its actor changed")
    bad.push(check)
    safe.push(check)
    if not bad.is_checkmate() or safe.is_checkmate() or not safe.is_check():
        raise ValueError("This study needs a mate and a check")
    return root, source, twin, bad, safe


def finish(case, engine, depths=DEPTHS):
    root, source, twin, bad, safe = trace(case)
    mv = source.parse_uci(case["capture"])
    report = []
    fallback = None
    for depth in sorted(depths, reverse=True):
        start = depth_read(engine, root, depth)
        source_best = depth_read(engine, source, depth)
        if not fallback:
            fallback = source.parse_uci(source_best.move)
            after = source.copy()
            after.push(fallback)
            if slow_mates(after):
                raise ValueError("Advertised defense allows mate")
        actual = (
            source_best
            if fallback.uci() == source_best.move
            else depth_read(engine, source, depth, fallback)
        )
        free = depth_read(engine, twin, depth)
        restricted = free if mv.uci() == free.move else depth_read(engine, twin, depth, mv)
        if any(v.cp is None for v in (source_best, actual, free, restricted)):
            raise ValueError("One line is a forced mate")
        if min(actual.value, restricted.value) < FLOOR:
            raise ValueError("The control or recommended defense looks lost")
        if max(source_best.value - actual.value, free.value - restricted.value) > GAP:
            raise ValueError("The capture or recommended defense fails the margin")
        if start.value + free.value > PLAUSIBILITY:
            raise ValueError("The alternative reply is too weak")
        report.append(
            dict(
                depth=depth,
                best_original=source_best.public(),
                defense=actual.public(),
                best_sibling=free.public(),
                capture=restricted.public(),
                antecedent=start.public(),
            )
        )
    return {
        **{k: case[k] for k in ("origin", "prior", "reply", "sibling", "capture", "mate")},
        "defense": fallback.uci(),
        "escapes": [x.uci() for x in safe.legal_moves],
        "engine": engine.name,
        "checks": report,
    }


def run(files, engine, max_count):
    seen = set()
    passed = []
    rejected = []
    for path in files:
        for item in json.loads(Path(path).read_text()):
            if not item.get("retains") or item["origin"] in seen:
                continue
            try:
                case = finish(item, engine)
                seen.add(item["origin"])
                passed.append(case)
                print("PASS", case["capture"], case["mate"], case["escapes"], flush=True)
            except ValueError as ex:
                rejected.append(str(ex))
                print("SKIP", item["capture"], str(ex), flush=True)
            if len(passed) >= max_count:
                return passed, rejected
    return passed, rejected


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("output")
    ap.add_argument("inputs", nargs="+")
    ap.add_argument("--engine")
    ap.add_argument("--count", type=int, default=12)
    args = ap.parse_args()
    t = time.perf_counter()
    with Engine(args.engine) as sf:
        passed, rejected = run(args.inputs, sf, args.count)
    Path(args.output).write_text(json.dumps(passed, indent=2) + "\n")
    print(
        json.dumps(
            dict(
                elapsed=round(time.perf_counter() - t, 3), passed=len(passed), failed=len(rejected)
            )
        )
    )
