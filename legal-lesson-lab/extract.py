"""Stream the CC0 January 2013 Lichess standard archive into local observations.

Requires python-chess and zstandard. No player names or PGN headers are saved.
"""

from __future__ import annotations

import argparse
import gzip
import io
import json
import re
import sys
import time
from collections import Counter

import chess
import zstandard

from exact import adjudicate, material, threat_if_idle

MOVES = re.compile(r"(?:\d+\.{1,3}|\{[^}]*\}|\$\d+)")
HEADER = re.compile(r'^\[(\w+) "(.*)"\]')
FAST = dict(Bullet="u", Blitz="b", Classical="c")


def games(path):
    with (
        io.BytesIO(path) if isinstance(path, bytes) else open(path, "rb") as fd,
        zstandard.ZstdDecompressor().stream_reader(fd) as rd,
    ):
        headers = {}
        for line in io.TextIOWrapper(rd, encoding="utf-8"):
            if line.startswith("["):
                tag = HEADER.match(line)
                if tag:
                    k, v = tag.groups()
                    headers[k] = v
            elif line.startswith("1. "):
                yield headers, MOVES.sub(" ", line).split()[:-1]
                headers = {}


def mine(headers, moves, idx, players, stats):
    mode = FAST.get(headers["Event"].split()[1])
    if not mode or "(" in "".join(moves):
        return []
    day = int(headers["UTCDate"][-2:]) if headers["UTCDate"].startswith("2013") else 0
    key = {chess.WHITE: "White", chess.BLACK: "Black"}
    seen = set()
    b = chess.Board()
    previous = None
    rows = []
    for i, san in enumerate(moves):
        if len(seen) == 2 or i > 100:
            break
        try:
            mv = b.parse_san(san.rstrip("!?"))
            if not mv:
                raise ValueError("Pass in standard game")
        except ValueError:
            stats["parse_fail_games"] += 1
            return []
        stats["visited_plies"] += 1
        if i >= 6 and b.turn not in seen and not b.is_check() and b.occupied.bit_count() >= 10:
            threats = threat_if_idle(b)
            if threats:
                stats["idle_mate"] += 1
                mat = material(b, b.turn)
                if mat >= -3:
                    outcomes = adjudicate(b)
                    n = len(outcomes)
                    fail = sum(bool(x) for x in outcomes.values())
                    if n >= 4 and fail and fail < n:
                        side = key[b.turn]
                        who = headers[side]
                        pid = players.setdefault(who, len(players))
                        elo = headers.get(side + "Elo", "")
                        if who not in ("?", "") and elo.isdigit() and 800 <= int(elo) <= 2100:
                            rows.append(
                                dict(
                                    g=idx,
                                    d=day,
                                    p=pid,
                                    e=int(elo),
                                    s=mode,
                                    prev=previous,
                                    fen=b.fen(),
                                    m=mv.uci(),
                                    n=n,
                                    f=fail,
                                    y=int(bool(outcomes[mv])),
                                )
                            )
                            seen.add(b.turn)
        previous = [mv.uci(), int(b.is_capture(mv)), int(b.is_check())]
        b.push(mv)
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("archive")
    ap.add_argument("output")
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--stop", type=int)
    args = ap.parse_args()
    players = {}
    stats = Counter()
    start = time.perf_counter()
    with gzip.open(args.output, "wt", compresslevel=3) as out:
        for i, (h, m) in enumerate(games(args.archive)):
            if args.stop and i >= args.stop:
                break
            if i < args.start:
                continue
            stats["games"] += 1
            for row in mine(h, m, i, players, stats):
                out.write(json.dumps(row, separators=(",", ":")) + "\n")
                stats["rows"] += 1
                stats["miss"] += row["y"]
            if stats["games"] % 5000 == 0:
                print(
                    f"{time.perf_counter() - start:.1f}s", dict(stats), file=sys.stderr, flush=True
                )
    print(
        json.dumps(
            dict(seconds=round(time.perf_counter() - start, 2), counts=stats, people=len(players))
        )
    )


if __name__ == "__main__":
    main()
