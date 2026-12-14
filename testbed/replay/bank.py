# SPDX-License-Identifier: AGPL-3.0-or-later
"""Create a reusable cache of model probabilities and engine checks for public opening positions."""
from model import Model, board, engine, analyze
from trials import grow
from collections import Counter
import time
import sys
import json
from pathlib import Path


def pull(path):
    if not Path(path).exists():
        return {}
    with open(path) as f:
        return {tuple(m): a for m, a in map(json.loads, f)}


def save(f, prefix, values):
    print(json.dumps([prefix, values], separators=(',', ':')), file=f, flush=True)


def sortorder(trials, support=8):
    roots = Counter(t.prefix for t in trials)
    roots = {r: n for r, n in roots.items() if n >= support}
    hist = Counter(t.prefix+(a.reply,) for t in trials if t.prefix in roots for a in t.answers[:4])
    parents = sorted(roots, key=lambda r: (-roots[r], r))
    positions = sorted(hist, key=lambda r: (-hist[r], -roots[r[:-1]], r))
    return parents, positions


def make_bank(support=8, nodes=24000, k=6, include_extra=5):
    start = time.time()
    trials = grow()
    roots, positions = sortorder(trials, support)
    print('root, child nodes', len(roots), len(positions), 'elapsed', round(time.time()-start, 1), flush=True)
    model = Model()
    ms = pull('priors.jsonl')
    with open('priors.jsonl', 'a') as f:
        def evalm(rows):
            for i, r in enumerate(rows):
                if r not in ms:
                    ms[r] = model(board(r))
                    save(f, r, ms[r])
                if i % 200 == 199:
                    print('maia', i+1, 'elapsed', round(time.time()-start, 1), flush=True)
        evalm(roots)
        known = set(positions+roots)
        for r in roots:
            b = board(r)
            for m in list(ms[r])[:include_extra]:
                x = r+(b.san(b.parse_uci(m)),)
                if x not in known:
                    positions.append(x)
                    known.add(x)
        evalm(positions)
    print('cached model', len(ms), 'elapsed', round(time.time()-start, 1), flush=True)
    if nodes:
        path = f'sf-{nodes}-{k}.jsonl'
        sfbank = pull(path)
        with engine() as sf, open(path, 'a') as f:
            for i, r in enumerate(dict.fromkeys(roots+positions)):
                if r in sfbank:
                    continue
                scores = analyze(sf, board(r), nodes=nodes, k=k)
                save(f, r, scores)
                if i % 50 == 49:
                    print('sf', i+1, 'elapsed', round(time.time()-start, 1), flush=True)
        print('done', round(time.time()-start, 1), flush=True)


if __name__ == '__main__':
    make_bank(*map(int, sys.argv[1:]))
