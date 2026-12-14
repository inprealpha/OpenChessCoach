"""Attach two prior plies to each record, keeping full game logs transient."""

from __future__ import annotations

import argparse
import gzip
import json
from collections import defaultdict

import chess

from exact import legal_uci


def load(path):
    with gzip.open(path, "rt") as fd:
        return [json.loads(line) for line in fd]


def unique(rows):
    seen = set()
    out = []
    for row in sorted(rows, key=lambda r: (r["d"], r["g"])):
        key = (row["p"], " ".join(row["fen"].split()[:4]))
        if key not in seen:
            seen.add(key)
            out.append(row)
    return out


def attach(archive, rows):
    from extract import games

    lookup = defaultdict(dict)
    for row in rows:
        ply = chess.Board(row["fen"]).ply()
        lookup[row["g"]][ply] = row
    if not lookup:
        return
    last = max(lookup)
    for i, (h, moves) in enumerate(games(archive)):
        if i > last:
            break
        if i not in lookup:
            continue
        b = chess.Board()
        targets = lookup[i]
        for ply in range(max(targets) + 1):
            if ply in targets:
                row = targets[ply]
                if b.fen() != row["fen"]:
                    raise ValueError("Replay mismatch")
                fork = b.copy(stack=2)
                their = fork.pop()
                ours = fork.pop()
                if their.uci() != row["prev"][0]:
                    raise ValueError("Unexpected last move")
                row.update(origin=fork.fen(), prior=ours.uci())
            b.push_san(moves[ply].rstrip("!?"))
    if not all("origin" in r for r in rows):
        raise ValueError("Missing original game for one or more records")


def replay(row):
    b = chess.Board(row["origin"])
    b.push(legal_uci(b, row["prior"]))
    b.push(legal_uci(b, row["prev"][0]))
    if b.fen() != row["fen"]:
        raise ValueError("Event has changed")
    return b


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("archive")
    ap.add_argument("events")
    ap.add_argument("output")
    args = ap.parse_args()
    raw = load(args.events)
    rows = unique(raw)
    attach(args.archive, rows)
    with gzip.open(args.output, "wt", compresslevel=3) as fd:
        for row in rows:
            fd.write(json.dumps(row, separators=(",", ":")) + "\n")
    print(json.dumps(dict(incoming=len(raw), retained=len(rows))))


if __name__ == "__main__":
    main()
