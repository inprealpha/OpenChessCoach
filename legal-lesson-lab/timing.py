"""Local end-to-end timing on the single public PGN, separate from model costs."""

from __future__ import annotations

import argparse
import io
import json
import statistics
import time
from pathlib import Path

import chess

from coach import BASE
from engine import Engine
from review import drill, latest


def timed(function, n):
    values = []
    for _ in range(n):
        start = time.perf_counter()
        function()
        values.append(1000 * (time.perf_counter() - start))
    return dict(
        n=n,
        median_ms=round(statistics.median(values), 3),
        p95_ms=round(statistics.quantiles(values, n=20, method="inclusive")[18], 3),
        range_ms=[round(min(values), 3), round(max(values), 3)],
    )


def measure(binary, n):
    pgn = (BASE / "examples" / "sample.pgn").read_text()

    def quiet():
        if latest(io.StringIO(pgn), chess.WHITE, automatic=True)[0] is not None:
            raise ValueError("A single game cannot trigger the automatic prompt")

    def review(sf):
        position = latest(io.StringIO(pgn), chess.WHITE)[0]
        if not position or drill(position, sf) is None:
            raise ValueError("The engine no longer supports the bundled example")

    def cold():
        with Engine(binary) as local:
            review(local)

    off = timed(quiet, n * 5)
    cold_result = timed(cold, n)
    with Engine(binary) as sf:
        review(sf)
        warm = timed(lambda: review(sf), n)
    return dict(engine=sf.name, automatic_no_engine=off, cold_engine=cold_result, warm_engine=warm)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--engine")
    p.add_argument("--samples", type=int, default=11)
    p.add_argument("--save", type=Path)
    args = p.parse_args()
    if args.samples < 2:
        p.error("Use at least two samples")
    data = json.dumps(measure(args.engine, args.samples), indent=2) + "\n"
    if args.save:
        args.save.write_text(data)
    print(data)
