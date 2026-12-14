# SPDX-License-Identifier: AGPL-3.0-or-later
"""How often would a generated question have been answerable in this archive?
Also swaps independent people's answers at matched questions as a negative control."""
import json
import numpy as np
from collections import Counter, defaultdict
from bank import pull
from policy import PersonModel, cast, choose, load, simple
from evaluate import Cluster, score


def options(root, anchor):
    return [z for z in root.common if z is not anchor and z.prob >= .05 and z.quiet]


def shortlist(root, anchor, i, m, sf):
    opts = options(root, anchor)
    if not opts:
        return {}
    prior = m.update(m.start, anchor, i)
    act = anchor.uci[i]
    qplan = {
        'common': max(opts, key=lambda z: (z.prob, z.reply)),
        'entropy': max(opts, key=lambda z: (z.ent, z.prob, z.reply)),
        'information': max(opts, key=lambda z: (m.value(anchor, i, z, prior), z.prob, z.reply))}
    # A targeted confirmation only when a legal original response remains inside the engine band.

    def valid(z):
        v = sf[z.prefix]
        return act in v and v[act] >= max(-75, max(v.values())-35) and sum(x >= max(-75, max(v.values())-35) for x in v.values()) >= 2
    good = [z for z in opts if valid(z)]
    if good:
        qplan['confirmation'] = max(good, key=lambda z: (z.prob, z.reply))
    return qplan


def independent(test, roots, settings):
    sf = pull('sf-24000-6.jsonl')
    assert len(sf) == 1688
    models = {}
    counts = Counter()
    recs = []
    for t in test:
        root, (a, b, c, y), (i, j, k, l) = cast(t, roots)
        if root not in models:
            models[root] = PersonModel(root, *settings['latent'])
        m = models[root]
        p = shortlist(root, a, i, m, sf)
        scores = {'Maia': score(y.maia, l), 'anchor': score(simple(y, [a], [i], *settings['simple']), l)}
        for name, q in p.items():
            counts[name+' eligible'] += 1
            if q is y:
                counts[name+' equal target'] += 1
            if q not in (b, c):
                continue
            h = j if q is b else k
            counts[name+' replayable'] += 1
            if q is b:
                counts[name+' tested at first opportunity'] += 1
            scores[name] = score(simple(y, [a, q], [i, h], *settings['simple']), l)
        recs.append((t.player, scores))
    out = dict(counts=dict(counts), n=len(test))
    for policies in [('common',), ('entropy',), ('information',), ('confirmation',), ('common', 'information'), ('common', 'entropy'), ('common', 'confirmation')]:
        chosen = [(p, s) for p, s in recs if all(k in s for k in policies)]
        y = {k: np.array([s[k] for p, s in chosen]) for k in ('Maia', 'anchor', *policies)}
        c = Cluster([p for p, s in chosen])
        d = y[policies[-1]]-y[policies[0] if len(policies) == 2 else 'anchor']
        out['+'.join(policies)] = {'n': len(chosen), 'players': c.names, 'averages': {k: q.mean(axis=0).tolist()
                                                                                      for k, q in y.items()}, 'last_minus_first': [c.estimate(d[:, j]) for j in range(3)]}
    return out


def swap(test, roots, settings, mode=0):
    # Disjoint pairs of people. The grouping key never uses the held-out answer.
    pools = defaultdict(list)
    for t in test:
        root, (a, b, c, y), (i, j, k, l) = cast(t, roots)
        q = choose(None, a, i, b, c, 'common')
        h = j if q is b else k
        key = (root.p, a.uci[i], q.reply)
        if mode >= 1:
            key += (a.reply,)
        if mode >= 2:
            key += (y.reply,)
        pools[key].append((t.player, a, i, q, h, y, l, t.answers[0].elo))
    used = set()
    pairs = []
    for key, g in sorted(pools.items(), key=lambda x: (-len(x[1]), x[0])):
        # Pair neighboring starting ratings. At most one trial per person across the entire check.
        g = sorted((s for s in g if s[0] not in used), key=lambda r: (r[-1], r[0]))
        for x1, x2 in zip(g[::2], g[1::2]):
            if abs(x1[-1]-x2[-1]) > 100:
                continue
            if x1[0] == x2[0] or min(x1[0], x2[0]) < 0:
                raise ValueError('pair')
            used.update((x1[0], x2[0]))

            def testone(x, answer):
                player, a, i, q, h, y, l, elo = x
                return np.array(score(simple(y, [a, q], [i, answer], *settings['simple']), l))
            native = (testone(x1, x1[4])+testone(x2, x2[4]))/2
            swapped = (testone(x1, x2[4])+testone(x2, x1[4]))/2
            pairs.append((native, swapped, abs(x1[-1]-x2[-1]), int(x1[4] != x2[4])))
    c = Cluster(range(len(pairs)))
    v = np.array([n for n, s, e, d in pairs])
    s = np.array([s for n, s, e, d in pairs])
    return dict(npairs=len(pairs), num_differ=sum(q[-1] for q in pairs), mean_elo_gap=float(np.mean([x[-2] for x in pairs])), native=v.mean(axis=0).tolist(), other=s.mean(axis=0).tolist(), contrasts=[c.estimate(v[:, j]-s[:, j]) for j in range(3)])


if __name__ == '__main__':
    train, test, roots = load(True)
    with open('settings.json') as f:
        settings = json.load(f)
    report = {'swap': [swap(test, roots, settings, k) for k in range(3)],
              'generation': independent(test, roots, settings)}
    with open('generation.json', 'w') as f:
        json.dump(report, f, indent=2)
    for r in report['swap']:
        print('swap', r['npairs'], r['num_differ'], np.round(r['contrasts'][:2], 4))
    print(report['generation']['counts'])
    for k, row in report['generation'].items():
        if k in ('n', 'counts'):
            continue
        print(k, row['n'], np.round(list(row['averages'].values()), 3), np.round(row['last_minus_first'][:2], 4))
