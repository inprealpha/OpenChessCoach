# SPDX-License-Identifier: AGPL-3.0-or-later
"""Recheck plausible costly moves at higher budgets before an exploratory outcome comparison."""
import time
from model import board
from guard import Screen
from bank import pull
from bank import engine, analyze, save


def targets(db, screen):
    for p, record in screen.strong.items():
        if not record['quiet'] or not record['safe'] or board(p).is_check():
            continue
        moves = [m for m, v in db[p].items() if m in record['risks'] and v >= .05]
        if moves:
            yield p, moves


def build():
    db = pull('priors.jsonl')
    screen = Screen(pull('sf-24000-6.jsonl'), pull('legal-90000.jsonl'))
    path = 'natural-bank.jsonl'
    done = pull(path)
    start = time.time()
    locations = list(targets(db, screen))
    print('positions', len(locations), flush=True)
    with engine() as sf, open(path, 'a') as f:
        for i, (p, moves) in enumerate(locations):
            if p in done:
                continue
            b = board(p)
            high = analyze(sf, b, nodes=240000, k=5)
            top = max(high, key=high.get)
            key = high[top]
            accepted = sorted([m for m in screen.strong[p]['safe'] if m in high and high[m] >= max(-75, key-35)])
            checks = {}
            rejected = []
            if -75 <= key <= 100 and accepted:
                for m in moves:
                    if m == top:
                        continue
                    pair = analyze(sf, b, nodes=120000, k=2, moves=[top, m])
                    checks[m] = pair
                    if pair[top]-pair[m] >= 100:
                        rejected.append(m)
            row = {'high': high, 'checks': checks, 'safe': accepted, 'harmful': rejected}
            save(f, p, row)
            if i % 10 == 9:
                print('verified', i+1, round(time.time()-start, 1), flush=True)
    print('finished', round(time.time()-start, 1), flush=True)


if __name__ == '__main__':
    build()
