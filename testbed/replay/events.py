# SPDX-License-Identifier: AGPL-3.0-or-later
import os
import sys
import zstandard as zstd
import re
from typing import NamedTuple
if 'TESTBED_PY' in os.environ:
    sys.path.append(os.environ['TESTBED_PY'])
import chess


class Event(NamedTuple):
    date: str
    speed: str
    w: int
    b: int
    we: int
    be: int
    result: int
    moves: tuple


HEADER = re.compile(r'^\[(\w+) "(.*?)"\]$', re.M)
MOVE = re.compile(
    r'\b(?:[a-h][1-8]|[a-h]x[a-h][1-8]|[NBRQK][a-h1-8]{0,2}x?[a-h][1-8]|O-O(?:-O)?)(?:=[NBRQ])?[+#]?')


def stream(n=18, source=None, group=None):
    # IDs exist only in this process for within-player grouping. Never store names, URLs or IDs.
    if group is None:
        group = {}
    with zstd.open(source if source is not None else os.environ['TESTBED_PGN'], mode='rt') as f:
        for line in f:
            if not line.startswith('[Event'):
                continue
            h = [line]
            for l in f:
                if l == '\n':
                    break
                h.append(l)
            pgn = next(f)
            tags = dict(HEADER.findall(''.join(h)))
            if 'FEN' in tags or 'Variant' in tags or tags['Result'] == '*':
                continue
            if not tags['WhiteElo'].isdigit() or not tags['BlackElo'].isdigit():
                continue
            w = group.setdefault(tags['White'], len(group))
            b = group.setdefault(tags['Black'], len(group))
            if '{' in pgn or '(' in pgn:
                pgn = re.sub(r'\{.*?\}|\(.*?\)', '', pgn)
            moves = tuple(MOVE.findall(pgn[:14*n])[:n])
            yield Event(tags['UTCDate']+tags['UTCTime'], tags['Event'].split()[1], w, b, int(tags['WhiteElo']), int(tags['BlackElo']), {'1-0': 1, '0-1': -1, '1/2-1/2': 0}[tags['Result']], moves)
