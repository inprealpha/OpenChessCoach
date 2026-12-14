"""Post-hoc overlap of January bank retrieval and fresh February contrasts."""

from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path

import chess

from engine import Engine
from history import load, replay
from retrieval import library, proofs
from siblings import ORDERS, original, sanitized, subjects


def key(row):
    return tuple(row[k] for k in ("origin", "prior", "reply", "capture"))


def compute(rows, screened, passed, sf):
    trained, _ = library()
    accepted = {key(v) + (v["sibling"],) for v in passed}
    kept = {k: set() for k in ORDERS}
    for candidate in screened:
        source = key(candidate)
        if source + (candidate["sibling"],) in accepted:
            for policy in candidate["policies"]:
                kept[policy].add(source)
    valid = set()
    bank = set()
    timings = []
    candidates = subjects(rows)
    if len({key(sanitized(row)) for row, k in candidates}) != len(candidates):
        raise ValueError("Repeated game positions require distinct event identifiers")
    for row, k in candidates:
        b = replay(row)
        m = chess.Move.from_uci(row["m"])
        reason, _ = original(sf, b)
        if reason:
            continue
        ident = key(sanitized(row))
        valid.add(ident)
        t = time.perf_counter()
        match = any(
            w.key(3) == v.key(3) for w, c, step, g in proofs(b, m) for v in trained.values()
        )
        timings.append((time.perf_counter() - t) * 1000)
        if match:
            bank.add(ident)
    out = {}
    for name, values in kept.items():
        if not values <= valid:
            raise ValueError("Generated case was never in the test population")
        out[name] = dict(
            exact_new=len(values),
            bank_and_new=len(values & bank),
            only_new=len(values - bank),
            only_bank=len(bank - values),
            combined=len(bank | values),
            neither=len(valid - (values | bank)),
        )
    return dict(
        source_total=len(candidates),
        playable=len(valid),
        bank_first=len(bank),
        bank_miss=len(valid - bank),
        after_source_screen_ms=dict(
            p50=round(statistics.median(timings), 4),
            p95=round(statistics.quantiles(timings, n=20, method="inclusive")[18], 4),
        ),
        policies=out,
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("events")
    ap.add_argument("screened")
    ap.add_argument("passed")
    ap.add_argument("report")
    ap.add_argument("--engine")
    args = ap.parse_args()
    with Engine(args.engine) as engine:
        result = compute(
            load(args.events),
            json.loads(Path(args.screened).read_text()),
            json.loads(Path(args.passed).read_text()),
            engine,
        )
    Path(args.report).write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result))
