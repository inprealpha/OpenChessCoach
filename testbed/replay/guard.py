# SPDX-License-Identifier: AGPL-3.0-or-later
"""Does the individual signal help choose between similarly evaluated moves?
Screen at two budgets. This observational analysis never makes an engine or user-strength guarantee.
"""
import json
import numpy as np
from bank import pull
from evaluate import Cluster
from policy import PersonModel, cast, choose, load, simple
from prospective import options


class Screen:
    def __init__(self, brief, wide):
        self.small = brief
        self.wide = wide
        self.strong = {}
        for r, v in wide.items():
            s = brief[r]
            b = max(s.values())
            w = max(v.values())
            self.strong[r] = dict(
                safe={m for m, u in s.items() if u >= max(-75, b-35) and v[m] >= max(-75, w-35)},
                risks={m for m, u in v.items() if w-u >= 100 and (m not in s or b-s[m] >= 75)},
                quiet=(min(b, w) >= -75 and max(b, w) <= 100),
            )

    def safe(self, z):
        return self.strong[z.prefix]['safe']

    def risk(self, z):
        return self.strong[z.prefix]['risks']

    def ordinary(self, z):
        return self.strong[z.prefix]['quiet'] and z.quiet


def band_value(m, a, i, p, q, z, good):
    # Expected improvement from seeing one answer before picking one of the safe moves at z.
    if len(good) < 2:
        return 0.
    ids = [z.index[l] for l in sorted(good)]
    joint = (m.table(q)*p) @ m.table(z)[ids].T
    return max(0., float(joint.max(axis=1).sum()-joint.sum(axis=0).max()))


def generated_value(m, a, i, p, q, screen):
    out = 0
    for z in m.root.common:
        if z is a or z is q or z.prob < .05 or not screen.ordinary(z):
            continue
        out += z.prob*band_value(m, a, i, p, q, z, screen.safe(z))
    return out


def pick(y, good, p):
    return max(sorted(good), key=lambda m: p[y.index[m]])


def guard_rows(trials, roots, settings, screen):
    models = {}
    for t in trials:
        root, (a, b, c, y), (i, j, k, l) = cast(t, roots)
        if any(z.prefix not in screen.strong for z in (a, b, c, y, *root.common)):
            continue
        if root not in models:
            models[root] = PersonModel(root, *settings['latent'])
        m = models[root]
        p = m.update(m.start, a, i)
        common = choose(m, a, i, b, c, 'common')
        h = j if common is b else k
        opts = options(root, a)
        generated = (opts[0] if opts else None)
        best = max((b, c), key=lambda z: (generated_value(m, a, i, p, z, screen), z.prob, z.reply))
        h2 = j if best is b else k
        after = m.update(p, common, h)
        active = m.update(p, best, h2)
        preds = {
            'population': y.maia,
            'anchor': simple(y, [a], [i], *settings['simple']),
            'common': simple(y, [a, common], [i, h], *settings['simple']),
            'latent_anchor': m.predict(p, y),
            'latent_common': m.predict(after, y),
            'latent_value': m.predict(active, y),
        }
        safe = screen.safe(y)
        risks = screen.risk(y)
        mv = y.uci[l]
        origin = a.uci[i]
        probe = common.uci[h]
        good_ids = [y.index[u] for u in sorted(safe)]
        bad_ids = [y.index[u] for u in sorted(risks)]
        r = dict(player=t.player, ordinary=screen.ordinary(y), available=common is generated, plausible=y.prob >= .05, quiet=y.quiet,
                 safe=len(safe), hazard=len(risks), chosen_safe=mv in safe, chosen_hazard=mv in risks,
                 origin_good=origin in screen.safe(a), probe_good=probe in screen.safe(common),
                 origin_legal=origin in y.index, origin_safe=origin in safe, origin_risk=origin in risks,
                 same_probe=probe == origin, carried=origin == mv,
                 ev=generated_value(m, a, i, p, common, screen), opt_ev=generated_value(m, a, i, p, best, screen),
                 p_target=y.prob, event=t.answers[3].event)
        for name, pred in preds.items():
            agreed = pick(y, safe, pred) if safe else None
            r[name+'_agreed'] = agreed
            r[name+'_hit'] = agreed == mv
            r[name+'_hazard_p'] = float(pred[bad_ids].sum())
            r[name+'_unsafe_top'] = y.uci[int(np.argmax(pred))] in risks
        yield r


def compare(rows, policies):
    if len(rows) < 3:
        return {'n': len(rows)}
    C = Cluster([r['player'] for r in rows], n=2500)
    vals = {k: np.asarray([r[k+'_hit'] for r in rows], dtype=float) for k in policies}
    out = {'n': len(rows), 'players': C.names, 'chosen_safe': sum(
        r['chosen_safe'] for r in rows), 'hit_rate': {k: float(v.mean()) for k, v in vals.items()}}
    for p, b in [('common', 'population'), ('anchor', 'population'), ('common', 'anchor'), ('latent_value', 'latent_common'), ('latent_common', 'latent_anchor')]:
        if p not in policies or b not in policies:
            continue
        change = [r[p+'_agreed'] != r[b+'_agreed'] for r in rows]
        out[p+' minus '+b] = {'delta': C.estimate(vals[p]-vals[b]), 'changed': sum(change),
                              'new_hits': int(vals[p][change].sum()), 'old_hits': int(vals[b][change].sum())}
    return out


def hazards(rows, policies):
    if len(rows) < 3:
        return {'n': len(rows)}
    truth = np.asarray([r['chosen_hazard'] for r in rows], dtype=float)
    C = Cluster([r['player'] for r in rows], n=2500)
    out = {'n': len(rows), 'players': C.names, 'errors': int(truth.sum())}
    scores = {}
    for name in policies:
        p = np.asarray([r[name+'_hazard_p'] for r in rows])
        scores[name] = (p-truth)**2
        top = np.argsort(-p, kind='stable')[:int(len(rows)*.2)]
        flagged = np.asarray([r[name+'_unsafe_top'] for r in rows])
        out[name] = dict(pred=float(np.mean(p)), brier=float(scores[name].mean()), top20_n=len(top), captured=int(
            truth[top].sum()), top_risky=int(flagged.sum()), top_risky_hits=int(truth[flagged].sum()))
    out['common minus population'] = C.estimate(scores['common']-scores['population'])
    out['common minus anchor'] = C.estimate(scores['common']-scores['anchor'])
    return out


def gate(test, roots, settings, screen):
    rows = list(guard_rows(test, roots, settings, screen))
    policies = ('population', 'anchor', 'common', 'latent_anchor', 'latent_common', 'latent_value')
    out = dict(n=len(rows))
    subsets = {
        'noncheck': lambda r: r['quiet'],
        'ordinary': lambda r: r['ordinary'],
        'common_target': lambda r: r['ordinary'] and r['plausible'],
        'generated': lambda r: r['ordinary'] and r['available'],
        'generated_common': lambda r: r['ordinary'] and r['available'] and r['plausible'],
    }
    for name, fn in subsets.items():
        z = [r for r in rows if fn(r)]
        viable = [r for r in z if r['safe'] >= 2]
        out[name] = dict(decision=compare(viable, policies), hazards=hazards(z, policies))
    out['reuse'] = {}
    for kind in ('origin_legal', 'origin_safe', 'origin_risk'):
        for known in (True, False):
            keep = [r for r in rows if r['quiet'] and r[kind] and (r['origin_good'] or not known)]
            out['reuse'][kind+'_'+('strong' if known else 'all')] = {k: [len(part), sum(r['carried'] for r in part)] for k, part in [
                ('all', keep), ('same', [r for r in keep if r['same_probe']]), ('different', [r for r in keep if not r['same_probe']])]}
    return out


if __name__ == '__main__':
    train, test, roots = load(True)
    with open('settings.json') as f:
        settings = json.load(f)
    S = Screen(pull('sf-24000-6.jsonl'), pull('legal-90000.jsonl'))
    partial = (len(S.strong) < 1688)
    print('positions', len(S.strong), 'partial', partial)
    result = gate(test, roots, settings, S)
    print('total', result['n'])
    for key, part in result.items():
        if key in ('n', 'reuse'):
            continue
        d = part['decision']
        h = part['hazards']
        print(key, d['n'], d['chosen_safe'], np.round(list(d['hit_rate'].values()), 3))
        print('human match', d['common minus population'], d['common minus anchor'])
        print('hazard', h['n'], h['errors'], h['population'], h['common'])
    print(result['reuse'])
    with open('partial.json' if partial else 'guard.json', 'w') as f:
        json.dump(result, f, indent=2)
