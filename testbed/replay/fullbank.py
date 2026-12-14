# SPDX-License-Identifier: AGPL-3.0-or-later
"""Offline audit of all legal moves at the same openings, independent of any recorded answer."""
import sys
import time
from bank import pull, save
from model import board, engine, analyze


def fullbank(nodes=90000, limit=None):
    start = time.time()
    db = pull('priors.jsonl')
    path = f'legal-{nodes}.jsonl'
    known = pull(path)
    print('starting', len(db), len(known), flush=True)
    with engine() as sf, open(path, 'a') as f:
        for i, r in enumerate(db):
            if limit and i >= limit:
                break
            if r in known:
                continue
            b = board(r)
            scores = analyze(sf, b, nodes=nodes, k=len(db[r]))
            if set(scores) != set(db[r]):
                raise ValueError(('missing moves', r))
            save(f, r, scores)
            if i % 50 == 49 or i < 5:
                print('sf', i+1, 'elapsed', round(time.time()-start, 1), flush=True)
    print('done', round(time.time()-start, 1), flush=True)


if __name__ == '__main__':
    fullbank(*map(int, sys.argv[1:]))
