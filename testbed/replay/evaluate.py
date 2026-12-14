# SPDX-License-Identifier: AGPL-3.0-or-later
"""Primary independent-player benchmark. Printed output contains only aggregates."""
import json
import math
import time
import numpy as np
from policy import PersonModel, cast, choose, load, simple
from collections import defaultdict


class Cluster:
    def __init__(self, keys, n=4000):
        self.keys = np.array(keys)
        names, id = np.unique(self.keys, return_inverse=True)
        self.idx = id
        self.sizes = np.bincount(id).astype(float)
        self.names = len(names)
        rng = np.random.default_rng(18891)
        weights = rng.multinomial(self.names, np.full(self.names, 1/self.names), size=n)
        self.weights = weights/(weights @ self.sizes)[:, None]

    def estimate(self, x):
        byperson = np.bincount(self.idx, weights=x)
        ci = np.percentile(self.weights @ byperson, [2.5, 97.5]).tolist()
        return [float(np.mean(x)), *ci]


def score(p, l):
    return (-math.log2(p[l]), float(np.argmax(p) == l), float(1-2*p[l]+p @ p))


def forecast(t, roots, settings, models):
    root, (a, b, c, y), (i, j, k, l) = cast(t, roots)
    if root not in models:
        models[root] = PersonModel(root, *settings['latent'])
    m = models[root]
    p = m.update(m.start, a, i)
    pred = {}
    pred['Maia'] = y.maia
    pred['Simple_anchor'] = simple(y, [a], [i], *settings['simple'])
    pred['Latent_anchor'] = m.predict(p, y)
    qplan = {}
    for policy in ('common', 'active', 'entropy', 'next'):
        q = choose(m, a, i, b, c, policy)
        h = (j if q is b else k)
        qplan[policy] = q
        pred[f'Simple_{policy}'] = simple(y, [a, q], [i, h], *settings['simple'])
        pred[f'Latent_{policy}'] = m.predict(m.update(p, q, h), y)
    pred['Simple_both'] = simple(y, [a, b, c], [i, j, k], *settings['simple'])
    pred['Latent_both'] = m.predict(m.update(m.update(p, b, j), c, k), y)
    return (a, b, c, y), (i, j, k, l), qplan, pred


def evaluate(trials, roots, settings):
    models = {}
    results = defaultdict(list)
    attr = defaultdict(list)
    started = time.time()
    cpu = time.process_time()
    for t in trials:
        (a, b, c, y), (i, j, k, l), qs, preds = forecast(t, roots, settings, models)
        for name, pred in preds.items():
            results[name].append(score(pred, l))
        cond = {
            'active_differs': qs['active'] is not qs['common'],
            'distinct_opponents': len(set(x.opp for x in t.answers[:4])) == 4,
            'same_speed': len(set(x.speed for x in t.answers[:4])) == 1,
            'deep': len(t.prefix) >= 5,
            'rare_target': y.prob < .05,
            'quiet_2pc': min(b.prob, c.prob) >= .02 and b.quiet and c.quiet,
            'quiet_5pc': min(b.prob, c.prob) >= .05 and b.quiet and c.quiet,
            'active5pc': qs['active'].prob >= .05,
            'active_answer_matches_anchor': qs['active'].uci[j if qs['active'] is b else k] == a.uci[i],
            'common_answer_matches_anchor': qs['common'].uci[j if qs['common'] is b else k] == a.uci[i],
            'active_can_repeat': a.uci[i] in qs['active'].index,
            'same_target_move_legal': a.uci[i] in y.index,
            'anchor_repeated': a.uci[i] == y.uci[l],
            'same_anchor_first_move': a.uci[i] == a.uci[0],
        }
        for key, flag in cond.items():
            attr[key].append(flag)
    print('forecast CPU seconds', round(time.process_time()-cpu, 3), 'wall', round(time.time()-started, 2))
    out = {k: np.asarray(v) for k, v in results.items()}
    C = Cluster([t.player for t in trials])
    result = {}
    result['N'] = len(C.keys)
    result['players'] = C.names
    result['averages'] = {k: np.mean(v, axis=0).tolist() for k, v in out.items()}
    result['contrasts'] = {}
    for alternative, ref in [('Simple_anchor', 'Maia'), ('Simple_common', 'Maia'), ('Simple_common', 'Simple_anchor'), ('Simple_active', 'Simple_common'), ('Latent_active', 'Latent_common'), ('Latent_active', 'Simple_common'), ('Simple_entropy', 'Simple_common'), ('Simple_next', 'Simple_common'), ('Simple_both', 'Simple_common'), ('Latent_common', 'Simple_common')]:
        diff = out[alternative]-out[ref]
        result['contrasts'][alternative+' minus '+ref] = [C.estimate(diff[:, m]) for m in range(3)]
    result['masks'] = {}
    for key, mask in attr.items():
        mask = np.asarray(mask)
        result['masks'][key] = dict(n=int(mask.sum()), p=float(mask.mean()), means={k: np.mean(
            out[k][mask], axis=0).tolist() for k in ['Maia', 'Simple_anchor', 'Simple_common', 'Simple_active', 'Latent_active']})
    return result


if __name__ == '__main__':
    train, test, roots = load(True)
    with open('settings.json') as f:
        settings = json.load(f)
    result = evaluate(test, roots, settings)
    with open('primary.json', 'w') as f:
        json.dump(result, f, indent=2)
    for k, v in result['averages'].items():
        print(k, np.round(v, 5))
    for k, v in result['contrasts'].items():
        print(k, np.round(v[0], 5), np.round(v[1], 5))
    for k, v in result['masks'].items():
        print(k, v['n'], round(v['p'], 3), np.round([m[0] for m in v['means'].values()], 3))
