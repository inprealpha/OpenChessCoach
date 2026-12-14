# SPDX-License-Identifier: AGPL-3.0-or-later
"""A descriptive move-order check. The candidate and three routes came from the February audit."""
import argparse
from collections import defaultdict
from pathlib import Path
import json
import os
from events import chess, stream

ORDERS = (
    'e4 e5 Nf3 Bc5 Bc4 Nf6',
    'e4 e5 Bc4 Nf6 Nf3 Bc5',
    'e4 e5 Nf3 Nf6 Bc4 Bc5',
    'e4 e5 Bc4 Bc5 Nf3 Nf6',
)
CANDIDATE = 'f3e5'


def position(moves):
    b = chess.Board()
    for m in moves:
        b.push_san(m)
    return b


def summary(games):
    if not games:
        return {'n': 0}
    return dict(n=len(games), played=sum(g.moves[6] == 'Nxe5' for g in games),
                white_accounts=len({g.w for g in games}), black_accounts=len({g.b for g in games}),
                mean_white=sum(g.we for g in games)/len(games), mean_black=sum(g.be for g in games)/len(games),
                blitz=sum(g.speed == 'Blitz' for g in games))


def run(source):
    prefixes = [tuple(x.split()) for x in ORDERS]
    boards = [position(x) for x in prefixes]
    assert len({b.fen() for b in boards}) == 1
    assert all(b.parse_san('Nxe5').uci() == CANDIDATE for b in boards)
    # Include all games reaching these four orders. Do not condition on any engine label or outcome.
    games = sorted((g for g in stream(7, source=source) if g.speed in ('Blitz', 'Classical')
                    and len(g.moves) >= 7 and g.moves[:6] in prefixes), key=lambda g: g.date)
    first = {}
    seen = defaultdict(set)
    for g in games:
        first.setdefault(g.w, g)
        seen[g.w].add(g.moves[:6])
    out = dict(fen=boards[0].fen(), candidate=CANDIDATE, all_routes=summary(games),
               multiple_route_accounts=sum(len(v) > 1 for v in seen.values()), routes=[])
    for p in prefixes:
        group = [g for g in games if g.moves[:6] == p]
        out['routes'].append(dict(order=' '.join(p), all_games=summary(group),
                                  first_by_white=summary([g for g in first.values() if g.moves[:6] == p])))
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, nargs='?', help='local Lichess standard rated .pgn.zst archive')
    parser.add_argument('--output', type=Path, help='optional aggregate JSON file')
    args = parser.parse_args()
    if args.source:
        src = args.source
    elif 'TESTBED_FEB' in os.environ:
        src = Path(os.environ['TESTBED_FEB'])
    else:
        from replication import fetch
        src = fetch()
    report = json.dumps(run(src), indent=2)
    print(report)
    if args.output:
        args.output.write_text(report+'\n')
