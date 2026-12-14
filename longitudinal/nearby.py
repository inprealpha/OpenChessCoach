# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for offline replay of the four 2014 archives.
"""Compare the previous move on the same board with one after the same five plies."""
from collections import Counter, defaultdict
from typing import NamedTuple

import chess
import numpy as np

from archive import Game
from inference import first, mean_score


class Example(NamedTuple):
    game: Game
    board_hit: bool
    start_hit: bool
    conflict: bool
    changed_white: bool
    same_san: bool
    start_newer: bool
    board_newer: bool


def vocabulary(fen):
    pos = chess.Board(fen)
    direct = {pos.san(m).encode(): m.uci() for m in pos.legal_moves}
    inverse = {u: s for s, u in direct.items()}
    assert len(direct) == len(inverse)
    return direct, inverse


def collect(other, prior_end=1):
    prefix = defaultdict(list)
    legal = {fen: vocabulary(fen) for fen in other}
    for fen, group in other.items():
        for g in group:
            if g.month <= prior_end:
                prefix[g.white, g.path[:5]].append((fen, g))
    for old in prefix.values():
        old.sort(key=lambda pair: (pair[1].time, pair[1].path))
    counts = Counter()
    pool = []
    for fen, group in other.items():
        prior = defaultdict(list)
        san_uci, uci_san = legal[fen]
        for g in group:
            if g.month <= prior_end:
                prior[g.white].append(g)
        for g in first(t for t in group if t.month > prior_end):
            counts['visits'] += 1
            exact = next((h for h in reversed(prior[g.white]) if h.path != g.path), None)
            if not exact:
                continue
            counts['other_route'] += 1
            close = next(((f, h) for f, h in reversed(
                prefix[g.white, g.path[:5]]) if h.path[-1] != g.path[-1]), None)
            if not close:
                continue
            counts['available'] += 1
            oldfen, near = close
            assert oldfen != fen and max(exact.time, near.time) < g.time
            near_san_uci, near_uci_san = legal[oldfen]
            a, b = san_uci[exact.answer], near_san_uci[near.answer]
            if b not in uci_san:
                counts['near_unavailable_here'] += 1
                continue
            if a not in near_uci_san:
                counts['exact_unavailable_there'] += 1
                continue
            counts['usable'] += 1
            now = san_uci[g.answer]
            pool.append(Example(g, now == a, now == b, a != b, exact.path[::2] != g.path[::2],
                                uci_san[b] == near.answer and near_uci_san[a] == exact.answer,
                                near.time > exact.time, near.time < exact.time))
    assert counts['usable'] == len(pool)
    return dict(counts), pool


def evaluate(pool):
    if not pool:
        return dict(n=0)
    games = [q.game for q in pool]
    y = np.array([(q.board_hit, q.start_hit) for q in pool], dtype=float)
    delta = y[:, 0] - y[:, 1]
    p = defaultdict(list)
    for g, d in zip(games, delta):
        p[g.white].append(d)
    report = dict(n=len(pool), white_accounts=len(p), board_hits=int(y[:, 0].sum()),
                  start_hits=int(y[:, 1].sum()), same_answer=sum(not q.conflict for q in pool),
                  neither=int(np.sum(y.sum(axis=1) == 0)), difference=mean_score(games, delta),
                  equal_white=float(np.mean([np.mean(t) for t in p.values()])))
    return report


def run(other):
    coverage, pool = collect(other, prior_end=1)
    result = dict(coverage=coverage)
    for name, cases in [('all', pool), ('start_newer', [q for q in pool if q.start_newer]),
                        ('board_newer', [q for q in pool if q.board_newer]),
                        ('same_san', [q for q in pool if q.same_san]),
                        ('changed_white', [q for q in pool if q.changed_white]),
                        ('unchanged_white', [q for q in pool if not q.changed_white])]:
        result[name] = dict(usable=evaluate(cases), conflicting=evaluate(
            [q for q in cases if q.conflict]))
    return result
