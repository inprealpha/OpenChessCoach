# SPDX-License-Identifier: AGPL-3.0-or-later
"""Can a forecast identify where spending one interaction is worthwhile?
One generated common question, median threshold calibrated independently, fixed held-out branch.
"""
import json
import numpy as np
from evaluate import Cluster, score
from policy import PersonModel, cast, load, simple
from prospective import options


def score_rows(trials, roots, settings):
    models = {}
    records = []
    for t in trials:
        root, (a, b, c, y), (i, j, k, l) = cast(t, roots)
        if root not in models:
            models[root] = PersonModel(root, *settings['latent'])
        m = models[root]
        opts = options(root, a)
        if not opts:
            continue
        q = opts[0]
        s = m.update(m.start, a, i)
        p = m.predict(s, q)
        v = m.value(a, i, q, s)
        # The deployed filter uses only the original game, the generated probe and Maia.
        metrics = {'information': v, 'entropy': q.ent, 'unpredictability': 1-p.max(), 'rarity': 1-q.prob}
        if q not in (b, c):
            records.append((t.player, metrics, None))
            continue
        h = j if q is b else k
        latent_before = score(m.predict(s, y), l)
        latent_after = score(m.predict(m.update(s, q, h), y), l)
        simple_before = score(simple(y, [a], [i], *settings['simple']), l)
        simple_after = score(simple(y, [a, q], [i, h], *settings['simple']), l)
        records.append((t.player, metrics, np.array([latent_before, latent_after, simple_before, simple_after])))
    return records


def economy(train, test, roots, settings):
    dev = score_rows(train, roots, settings)
    rows = score_rows(test, roots, settings)
    supported = [r for r in rows if r[2] is not None]
    y = np.array([r[2] for r in supported])
    c = Cluster([r[0] for r in supported])
    result = {}
    for key in ('information', 'entropy', 'unpredictability', 'rarity'):
        # Fix threshold at median before assigning any held-out decisions.
        values = [r[1][key] for r in dev]
        median = float(np.median(values))
        eligible = np.array([r[1][key] >= median for r in rows])
        mask = np.array([r[1][key] >= median for r in supported])
        r = {'threshold': median, 'n': len(supported), 'eligible': float(
            eligible.mean()), 'asked': float(mask.mean()), 'yes': int(mask.sum())}
        for label, s in [('latent', 0), ('simple', 2)]:
            gain = y[:, s+1]-y[:, s]
            ask = gain*mask[:, None]
            value = {'raw': gain.mean(0).tolist(), 'asked': gain[mask].mean(0).tolist(
            ), 'skipped': gain[~mask].mean(0).tolist(), 'combined': ask.mean(0).tolist()}
            for k, diff in [('against_all', ask-gain), ('against_none', ask), ('against_random', ask-gain*mask.mean())]:
                value[k] = [c.estimate(diff[:, j]) for j in range(3)]
            r[label] = value
        result[key] = r
    return result


if __name__ == '__main__':
    train, test, roots = load(True)
    with open('settings.json') as f:
        settings = json.load(f)
    report = economy(train, test, roots, settings)
    with open('economy.json', 'w') as f:
        json.dump(report, f, indent=2)
    for key, r in report.items():
        print(key, 'threshold', round(r['threshold'], 4), 'frac', r['asked'], 'N', r['yes'])
        for p in ('latent', 'simple'):
            print(p, 'asked/skip/all', np.round([r[p][x][0] for x in ('asked', 'skipped', 'raw')], 4), 'combined vs random', np.round(
                r[p]['against_random'][0], 4), 'combined vs all', np.round(r[p]['against_all'][0], 4))
