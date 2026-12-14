"""Replicate the sampling method on a separate public CC0 archive.

The input file may also be a pipe. The compressed archive stays in memory.
No headers or cross-month account mappings are retained.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import sys
import time
from collections import Counter

from extract import games, mine
from history import attach, unique


def main(path, out):
    start = time.perf_counter()
    if path == "-":
        data = sys.stdin.buffer.read(24_000_000)
    else:
        with open(path, "rb") as fd:
            data = fd.read(24_000_000)
    if len(data) != 18151480:
        raise ValueError("Expected the February 2013 standard archive")
    players = {}
    rows = []
    stats = Counter()
    for i, (h, m) in enumerate(games(data)):
        stats["games"] += 1
        if not (h["UTCDate"].startswith("2013.02")):
            stats["other_month"] += 1
            continue
        # Reuse the same sampling code. Offset the calendar day so that
        # all February rows are strictly beyond the January study.
        date = int(h["UTCDate"][-2:])
        for r in mine(h, m, i, players, stats):
            r["d"] = date + 31
            stats["miss"] += r["y"]
            rows.append(r)
        if (i + 1) % 10000 == 0:
            print(
                i + 1,
                "games",
                round(time.perf_counter() - start, 2),
                "s",
                file=sys.stderr,
                flush=True,
            )
    dedup = unique(rows)
    attach(data, dedup)
    with gzip.open(out, "wt", compresslevel=3) as fh:
        for row in dedup:
            fh.write(json.dumps(row, separators=(",", ":")) + "\n")
    print(
        json.dumps(
            dict(
                sha256=hashlib.sha256(data).hexdigest(),
                counts=stats,
                source=len(rows),
                retained=len(dedup),
                seconds=round(time.perf_counter() - start, 2),
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive")
    p.add_argument("output")
    args = p.parse_args()
    main(args.archive, args.output)
