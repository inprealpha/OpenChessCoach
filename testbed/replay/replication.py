# SPDX-License-Identifier: AGPL-3.0-or-later
"""Frozen generation policy evaluated on the next full month, with anonymous in-memory joins."""
import json
import numpy as np
from pathlib import Path
from model import board
from trials import grow
from evaluate import Cluster, score
from policy import lookup, normalize
from bank import pull
from guard import Screen, pick
from model import Model
import io
import hashlib
import os
import urllib.request
from typing import NamedTuple

URL = 'https://database.lichess.org/standard/lichess_db_standard_rated_2013-02.pgn.zst'
DIGEST = 'c136acdf343293c45252906fee91e3b561fb26a936979f52dbe04bb649a2fd86'


def fetch():
    if 'TESTBED_FEB' in os.environ:
        data = Path(os.environ['TESTBED_FEB']).read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=120) as h:
            data = h.read()
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError('wrong public archive checksum')
    return io.BytesIO(data)


def acquire():
    groups = {}
    jan = grow(minimum=3, group=groups)
    jan_four = [t for t in jan if len(t.answers) >= 4]
    roots = lookup(jan_four, pull('priors.jsonl'))
    in_four = {t.player for t in jan_four if t.prefix in roots}
    before = len(groups)
    print('January sampled players, all, parents', len(in_four), before, len(roots), flush=True)
    feb = grow(minimum=3, source=fetch(), group=groups)
    print('February opportunities at any parent', len(feb), flush=True)
    groups.clear()
    return [t for t in feb if t.prefix in roots], roots, in_four, before


def adjust(y, *mov):
    p = y.calibrated(1.2)
    for m in mov:
        if m in y.index:
            p[y.index[m]] *= 3
    return normalize(p)


class Observation(NamedTuple):
    player: int
    ask: bool
    found: bool
    scores: dict
    safe: dict


def replay(trials, roots, screen=None):
    db = next(iter(roots.values())).db
    extras = 'auxiliary-maia.jsonl'
    db.update(pull(extras))
    model = None
    records = []
    with open(extras, 'a') as f:
        for t in trials:
            root = roots[t.prefix]
            a, b, y = t.answers[:3]
            anchor = board(root.p+(a.reply,)).parse_san(a.move).uci()
            opts = [q for q in root.common if q.r != a.reply and q.prob >= .05 and q.quiet]
            if not opts:
                records.append(Observation(t.player, False, False, {}, {}))
                continue
            q = opts[0]
            ask = bool(adjust(q, anchor).max() <= .5)
            if q.r != b.reply:
                records.append(Observation(t.player, ask, False, {}, {}))
                continue
            # Access the historical answer and held-out move only after the question and gate are set.
            probe = q.uci[q.san_index(b.move)]
            position = root.p+(y.reply,)
            if position not in db:
                if model is None:
                    model = Model()
                db[position] = model(board(position))
                from bank import save
                save(f, position, db[position])
            target = root.get(y.reply)
            l = target.san_index(y.move)
            truths = target.uci[l]
            preds = {'Maia': target.maia, 'A': adjust(target, anchor), 'B': adjust(
                target, probe), 'AB': adjust(target, anchor, probe)}
            scores = {name: np.array(score(p, l)) for name, p in preds.items()}
            safety = {}
            if screen is not None and position in screen.strong and screen.ordinary(target):
                good = screen.safe(target)
                if len(good) >= 2:
                    safety = {name: float(pick(target, good, p) == truths) for name, p in preds.items()}
            records.append(Observation(t.player, ask, True, scores, safety))
    return records


def results(rows):
    supported = [r for r in rows if r.found]
    r = {'total': len(rows), 'total_people': len(set(t.player for t in rows)),
         'ask_total': sum(t.ask for t in rows), 'n': len(supported)}
    if not supported:
        return r
    c = Cluster([r.player for r in supported])
    mask = np.array([r.ask for r in supported], dtype=float)
    r['people'] = c.names
    r['asked'] = int(mask.sum())
    y = {k: np.array([r.scores[k] for r in supported]) for k in supported[0].scores}
    y['gate'] = np.where(mask[:, None], y['AB'], y['A'])
    r['means'] = {k: v.mean(0).tolist() for k, v in y.items()}
    r['deltas'] = {}
    for new, base in [('AB', 'A'), ('AB', 'B'), ('AB', 'Maia'), ('gate', 'A'), ('gate', 'AB')]:
        d = y[new]-y[base]
        r['deltas'][f'{new} minus {base}'] = [c.estimate(d[:, j]) for j in range(d.shape[1])]
    d = y['AB']-y['A']
    r['ask_delta'] = d[mask.astype(bool)].mean(0).tolist()
    r['skip_delta'] = d[~mask.astype(bool)].mean(0).tolist()
    def toboot(x): return c.weights @ np.bincount(c.idx, weights=x)
    fr = toboot(mask)
    # In each player bootstrap replicate, compare with the same expected share of questions.

    def against_random(x):
        vals = toboot(x*mask)-fr*toboot(x)
        return [float((x*mask).mean()-x.mean()*mask.mean()), *np.percentile(vals, [2.5, 97.5]).tolist()]
    r['deltas']['gate minus random'] = [against_random(d[:, j]) for j in range(d.shape[1])]
    good = [r for r in supported if r.safe]
    if good:
        c = Cluster([r.player for r in good])
        y = {k: np.array([r.safe[k] for r in good]) for k in good[0].safe}
        y['gate'] = np.where([r.ask for r in good], y['AB'], y['A'])
        r['safe_both'] = {'n': len(good), 'people': c.names, 'means': {k: float(v.mean()) for k, v in y.items()}, 'AB minus A': c.estimate(
            y['AB']-y['A']), 'AB minus Maia': c.estimate(y['AB']-y['Maia']), 'gate minus A': c.estimate(y['gate']-y['A'])}
    return r


def main():
    trials, roots, in_four, before = acquire()
    full = pull('legal-90000.jsonl')
    screen = Screen(pull('sf-24000-6.jsonl'), full) if len(full) == 1688 else None
    rows = replay(trials, roots, screen)
    out = {}
    subsets = {'independent': [r for r in rows if r.player not in in_four],
               'all': rows, 'new': [r for r in rows if r.player >= before]}
    for name, sel in subsets.items():
        v = results(sel)
        out[name] = v
        print(name, v['n'], v['total'], v['people'], v['asked'])
        print('means', np.round(list(v['means'].values()), 4))
        print('AB-A', np.round(v['deltas']['AB minus A'][:2], 4),
              'gate-random', np.round(v['deltas']['gate minus random'][:2], 4))
        print('ask, skip', np.round([v['ask_delta'], v['skip_delta']], 4))
        if 'safe_both' in v:
            print('safe', v['safe_both'])
    with open('replication.json', 'w') as f:
        json.dump(out, f, indent=2)


if __name__ == '__main__':
    main()
