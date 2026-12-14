# SPDX-License-Identifier: AGPL-3.0-or-later
"""Offline check of the next real human move after the naturally generated opening alternative."""
import time
from replication import fetch
from model import board
from trials import grow
from bank import pull
from policy import Root
from bank import engine, analyze, save
from collections import defaultdict, Counter


def when_next(trials, roots):
    for t in trials:
        root = roots[t.prefix]
        a, q, y = t.answers[:3]
        proposals = [z for z in root.common if z.r != a.reply and z.quiet and z.prob >= .05]
        if not proposals or proposals[0].r != q.reply:
            continue
        yield t, root, a, q, y


def followkey(t, answer):
    if len(answer.follow) < 2:
        return None
    return (t.prefix+(answer.reply, answer.move, answer.follow[0]), answer.follow[1])


def followbank():
    db = pull('priors.jsonl')
    roots = {r: Root(r, db) for r in list(db)[:139]}
    data = grow(minimum=3, source=fetch())
    trials = [t for t in data if t.prefix in roots]
    positions = defaultdict(Counter)
    for t, root, a, q, y in when_next(trials, roots):
        for answer in (q, y):
            if followkey(t, answer) is None:
                continue
            p, move = followkey(t, answer)
            positions[p][move] += 1
    print('target positions', len(positions), 'distinct actions', sum(len(v)
          for v in positions.values()), 'observations', sum(sum(v.values()) for v in positions.values()), flush=True)
    start = time.time()
    path = 'follow-bank.jsonl'
    known = pull(path)
    with engine() as sf, open(path, 'a') as f:
        for i, p in enumerate(sorted(positions, key=lambda p: (-sum(positions[p].values()), p))):
            if p in known:
                continue
            b = board(p)
            # First take a move from a fresh unconstrained search. Verify each action against that move.
            winners = analyze(sf, b, nodes=24000, k=2)
            best = max(winners, key=winners.get)
            row = {'top': best, 'scores': winners, 'action': {}}
            for san in sorted(positions[p]):
                m = b.parse_san(san).uci()
                if m == best:
                    row['action'][san] = [0, 0]
                    continue
                pair = analyze(sf, b, nodes=18000, k=2, moves=[best, m])
                diff = max(pair.values())-pair[m]
                verify = diff
                if diff >= 75:
                    # Require the large deficit to persist in a fresh, larger pair search.
                    pair2 = analyze(sf, b, nodes=80000, k=2, moves=[best, m])
                    verify = max(pair2.values())-pair2[m]
                row['action'][san] = [diff, verify]
            save(f, p, row)
            if i % 100 == 99:
                print('checked', i+1, round(time.time()-start, 2), flush=True)
    print('finished', round(time.time()-start, 2), flush=True)


if __name__ == '__main__':
    followbank()
