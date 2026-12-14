# SPDX-License-Identifier: AGPL-3.0-or-later
"""Observed results of natural, independently screened risky moves versus safer alternatives.
This is an association from historical games, not a counterfactual training effect.
"""
from replication import fetch
from events import stream
from bank import board, pull
from evaluate import Cluster
from collections import defaultdict, Counter
from typing import NamedTuple
import numpy as np
import json


class Exposure(NamedTuple):
    player: int
    opponent: int
    elo: int
    rival: int
    outcome: int
    speed: str
    position: tuple
    move: str
    high: bool
    event: int


def collect(with_reply=False):
    natural = pull('natural-bank.jsonl')
    assert len(natural) == 176
    samples = {r: w for r, w in natural.items() if 4 <= len(r) <= 10 and w['safe'] and w['harmful']}
    actions = {}
    for r, w in samples.items():
        b = board(r)
        actions[r] = {b.san(b.parse_uci(m)): label for label, subset in [
            (True, w['harmful']), (False, w['safe'])] for m in subset}
    eligible = 0
    observed = []
    replies = {}
    data = sorted((e for e in stream(12, source=fetch()) if e.speed in (
        'Blitz', 'Classical')), key=lambda e: e.date)
    for idx, e in enumerate(data):
        for d in range(4, 11):
            if len(e.moves) <= d:
                break
            p = e.moves[:d]
            if p not in samples:
                continue
            eligible += 1
            m = e.moves[d]
            # Stop at the first eligible position even if the move did not meet either label.
            if m not in actions[p]:
                break
            person = (e.b, e.w, e.be, e.we, -e.result) if d % 2 else (e.w, e.b, e.we, e.be, e.result)
            observed.append(Exposure(*person, e.speed, p, m, actions[p][m], idx))
            if with_reply and len(e.moves) > d+1:
                replies[idx] = e.moves[d+1]
            break
    print('games, verified boards, first eligible, classified', len(
        data), len(samples), eligible, len(observed), flush=True)
    if with_reply:
        return observed, replies
    return observed, dict(games=len(data), positions=len(samples), exposed=eligible, classified=len(observed), risk=sum(r.high for r in observed))


def match(rows, same=False):
    pool = defaultdict(list)
    for r in rows:
        if r.high:
            continue
        pool[(r.position, r.speed, r.player if same else None)].append(r)
    pairs = []
    used = set()
    for x in rows:
        if not x.high or x.player in used:
            continue
        candidates = [r for r in pool[(x.position, x.speed, x.player if same else None)]
                      if r.player not in used and ((r.player == x.player) == same)
                      and abs(r.elo-x.elo) <= 100 and abs(r.rival-x.rival) <= 100
                      and x.opponent != r.opponent]
        if not candidates:
            continue
        y = min(candidates, key=lambda a: (abs(a.elo-x.elo)+abs(a.rival-x.rival), abs(a.event-x.event), a.event))
        pairs.append((x, y))
        used.update([x.player, y.player])
    return pairs


def summary(pairs):
    n = len(pairs)
    if n < 3:
        return {'n': n}
    c = Cluster(range(n))

    def empirical(e):
        score = (e.outcome+1)/2
        expected = 1/(1+10**((e.rival-e.elo)/400))
        return [e.outcome == 1, score, score-expected]
    high = np.array([empirical(x) for x, y in pairs])
    safe = np.array([empirical(y) for x, y in pairs])
    out = {'n': n, 'distinct_positions': len({x.position for x, y in pairs}),
           'largest_position_n': max(Counter(x.position for x, y in pairs).values()),
           'learner_abs_rating_gap': float(np.average([abs(x.elo-y.elo) for x, y in pairs])),
           'opponent_abs_rating_gap': float(np.average([abs(x.rival-y.rival) for x, y in pairs])),
           'blitz': sum(x.speed == 'Blitz' for x, y in pairs)}
    for label, group in [('risky', [x for x, y in pairs]), ('safer', [y for x, y in pairs])]:
        out[label] = {'wdl': [sum(r.outcome == k for r in group) for k in (1, 0, -1)],
                      'elo': float(np.mean([r.elo for r in group])), 'rival': float(np.mean([r.rival for r in group]))}
    for k, col in enumerate(('wins', 'score', 'adjusted')):
        out[col+'_safer_minus_risky'] = c.estimate(safe[:, k]-high[:, k])
    return out


if __name__ == '__main__':
    rows, out = collect()
    out['different_people'] = summary(match(rows))
    out['same_person'] = summary(match(rows, same=True))
    print(out)
    with open('outcomes.json', 'w') as f:
        json.dump(out, f, indent=2)
