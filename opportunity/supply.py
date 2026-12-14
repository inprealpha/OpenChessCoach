"""Recalculate the exercise supply in 139 prefiltered public positions.

With --sweep, verify that the prefilter produced the same frozen records as
the full 400-game public CSV sweep. See README.md for that slower command.
"""
import argparse
from itertools import combinations
import json
from pathlib import Path
import chess
from audit import mate_moves, forced_in_two


def selected(row):
    moves = list(row['m'].values())
    # Some move avoids immediate mate and no single mate covers all bad moves.
    return bool(moves) and len(moves) < row['n'] and not set.intersection(*map(set, moves))


def controlled(board, singles, blanks):
    for (u, x), (v, y) in combinations(singles.items(), 2):
        if x == y or u[:2] != v[:2]:
            continue
        for w in blanks:
            if w[:2] != u[:2]:
                continue
            ok = True
            for move in (u, v, w):
                m = board.parse_uci(move)
                if m.promotion or board.is_capture(m) or board.is_castling(m) or board.gives_check(m):
                    ok = False
                    break
                board.push(m)
                ok = all(board.is_legal(r) and board.gives_check(r)
                         for r in [chess.Move.from_uci(x), chess.Move.from_uci(y)])
                board.pop()
                if not ok:
                    break
            if ok:
                yield u, v, w


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sweep', type=Path)
    args = parser.parse_args()
    rows = list(map(json.loads, Path(__file__).with_name('prefilter.jsonl').read_text().splitlines()))
    if args.sweep:
        sweep = list(map(json.loads, args.sweep.read_text().splitlines()))
        assert len(sweep) == 1198 and sum(r['a'] in r['m'] for r in sweep) == 189
        assert [q for q in sweep if selected(q)] == rows
        print('Full sweep matches the 139 prefiltered records.')
    groups = {k: set() for k in ['distinct', 'played', 'controlled', 'no_forced_mate_in_two']}
    assert len(rows) == 139
    for row in rows:
        key = row['i'], row['j']
        b = chess.Board(row['b'])
        assert b.is_valid() and b.legal_moves.count() == row['n'] and selected(row)
        b.parse_uci(row['a'])
        outcomes = {}
        for move in b.legal_moves:
            b.push(move)
            mates = mate_moves(b)
            b.pop()
            if mates:
                outcomes[move.uci()] = mates
        assert outcomes == {m: sorted(v) for m, v in row['m'].items()}
        singles = {m: v[0] for m, v in outcomes.items() if len(v) == 1}
        blanks = {m.uci() for m in b.legal_moves} - outcomes.keys()
        if len(set(singles.values())) < 2 or not blanks:
            continue
        groups['distinct'].add(key)
        if row['a'] in outcomes:
            groups['played'].add(key)
        for u, v, w in controlled(b, singles, sorted(blanks)):
            assert row['a'] not in (u, v, w)
            groups['controlled'].add(key)
            b.push_uci(w)
            if not forced_in_two(b):
                groups['no_forced_mate_in_two'].add(key)
            b.pop()
    counts = {k: (len(g), len({i for i, j in g})) for k, g in groups.items()}
    assert counts == dict(distinct=(123, 65), played=(13, 12), controlled=(9, 8),
                          no_forced_mate_in_two=(8, 7)), counts
    for label, (positions, games) in counts.items():
        print(label, positions, 'positions in', games, 'games')


if __name__ == '__main__':
    main()
