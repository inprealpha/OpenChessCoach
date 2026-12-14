# SPDX-License-Identifier: AGPL-3.0-or-later
"""Secondary February checks. Keep question utility, repertoire preference and actual outcomes distinct."""
import json
import numpy as np
from bank import pull
from model import board
from policy import entropy
from guard import Screen, pick
from evaluate import Cluster, score
from replication import acquire, adjust
from followbank import when_next, followkey


def facts(trials, roots, screen, follow):
    db = next(iter(roots.values())).db
    db.update(pull('auxiliary-maia.jsonl'))
    for t, r, a, q, y in when_next(trials, roots):
        u = board(t.prefix+(a.reply,)).parse_san(a.move).uci()
        Q = r.get(q.reply)
        v = Q.uci[Q.san_index(q.move)]
        Y = r.get(y.reply)
        j = Y.san_index(y.move)
        w = Y.uci[j]
        p = adjust(Q, u)
        ask = p.max() <= .5
        m = Y.maia
        A = adjust(Y, u)
        B = adjust(Y, v)
        AB = adjust(Y, u, v)
        G = AB if ask else A
        strict = bool(ask and screen.ordinary(Q) and len(screen.safe(Q)) >= 2)
        P = {'Maia': m, 'A': A, 'B': B, 'AB': AB, 'gate': G, 'screened': AB if strict else A}
        elo_expected = 1/(1+10**((y.rival-y.elo)/400))
        f = dict(player=t.player,
                 ask=bool(ask), strict=strict, baseline_max=float(Q.maia.max()), baseline_ent=-entropy(Q.maia), own_max=float(p.max()),
                 observed_gain=np.array(score(AB, j))-np.array(score(A, j)),
                 repeated=u == v, prior_evidence=int(w == u)+int(w == v), same_all=u == v == w,
                 result=y.outcome, residual=(1+y.outcome)/2-elo_expected, elo=y.elo,
                 Q_good=v in screen.safe(Q), Q_ordinary=screen.ordinary(Q),
                 C_covered=Y.prefix in screen.strong, C_ordinary=False, C_ambiguous=False)
        for letter, ans in [('Q', q), ('C', y)]:
            key = followkey(t, ans)
            if key is None:
                f[letter+'_next'] = None
            else:
                x, h = key
                vals = follow[x]['action'][h]
                f[letter+'_next'] = int(min(vals) >= 100)
        if f['C_covered']:
            safe = screen.safe(Y)
            risk = screen.risk(Y)
            f.update(C_ordinary=screen.ordinary(Y), C_safe=w in safe, C_harm=w in risk, C_ambiguous=len(safe) >= 2,
                     A_C_danger=u in risk, A_C_safe=u in safe, Q_C_danger=v in risk, Q_C_safe=v in safe)
            for name, pred in P.items():
                choice = pick(Y, safe, pred) if safe else None
                f[name+'_agreed'] = choice
                f[name+'_hit'] = choice == w
                f[name+'_risk'] = Y.uci[int(np.argmax(pred))] in risk
                f[name+'_mass'] = float(pred[[Y.index[z] for z in sorted(risk)]].sum())
            for label, seen in [('reuse_A', [u]), ('reuse_latest', [v, u]), ('reuse_gate', ([v, u] if ask else [u]))]:
                choice = next((m for m in seen if m in safe), f['Maia_agreed'])
                f[label+'_agreed'] = choice
                f[label+'_hit'] = choice == w
        yield f


def tie_gate(values, n):
    cutoff = np.sort(values)[n-1]
    sure = values < cutoff
    tied = values == cutoff
    return sure.astype(float)+tied*((n-sure.sum())/tied.sum())


def comparator(rows):
    c = Cluster([r['player'] for r in rows])
    ask = np.array([r['ask'] for r in rows], float)
    gain = np.array([r['observed_gain'] for r in rows])
    out = {'n': len(rows), 'people': c.names, 'asked': int(ask.sum())}
    screened = np.array([r['strict'] for r in rows], float)
    out['screened'] = {
        'asked': int(screened.sum()),
        'minus_anchor': [c.estimate(screened * gain[:, j]) for j in range(3)],
        'minus_gate': [c.estimate((screened-ask) * gain[:, j]) for j in range(3)]
    }
    for key in ('baseline_max', 'baseline_ent'):
        alternative = tie_gate(np.array([r[key] for r in rows]), int(ask.sum()))
        delta = (ask-alternative)[:, None]*gain
        out[key] = {'overlap': float((ask*alternative).sum()),
                    'personal_minus_other': [c.estimate(delta[:, j]) for j in range(3)]}
    return out


def agreement(rows):
    c = Cluster([r['player'] for r in rows])
    keys = ('Maia', 'A', 'B', 'AB', 'gate', 'reuse_A', 'reuse_latest', 'reuse_gate', 'screened')
    x = {k: np.array([r[k+'_hit'] for r in rows], float) for k in keys}
    out = dict(n=len(rows), people=c.names, safe_hits=sum(r['C_safe'] for r in rows),
               hit={k: float(t.mean()) for k, t in x.items()})
    for alt, base in [('gate', 'A'), ('gate', 'Maia'), ('AB', 'A'), ('AB', 'B'), ('AB', 'Maia'), ('gate', 'reuse_A'), ('gate', 'reuse_gate'), ('AB', 'reuse_latest'), ('screened', 'A'),
                      ('reuse_gate', 'reuse_A'), ('reuse_latest', 'reuse_A'), ('reuse_gate', 'reuse_latest')]:
        changes = np.array([r[alt+'_agreed'] != r[base+'_agreed'] for r in rows])
        out[alt+' minus '+base] = {'delta': c.estimate(x[alt]-x[base]), 'changed': int(changes.sum()),
                                   'new_hits': int(x[alt][changes].sum()), 'old_hits': int(x[base][changes].sum())}
    return out


def danger(rows):
    c = Cluster([r['player'] for r in rows])
    truth = np.array([r['C_harm'] for r in rows], float)
    out = {'n': len(rows), 'people': c.names, 'n_harm': int(truth.sum())}
    losses = {}
    for key in ('Maia', 'A', 'AB', 'gate'):
        predicted = np.array([r[key+'_mass'] for r in rows])
        losses[key] = (predicted-truth)**2
        alert = np.array([r[key+'_risk'] for r in rows])
        select = tie_gate(-predicted, round(.2*len(rows)))
        out[key] = {'brier': float(losses[key].mean()), 'veto_count': int(alert.sum()),
                    'veto_actual': int(truth[alert].sum()), 'detected_at_20pct': float(truth @ select)}
    out['gate minus Maia'] = c.estimate(losses['gate']-losses['Maia'])
    out['gate minus A'] = c.estimate(losses['gate']-losses['A'])
    out['two_prior_danger'] = sum(r['repeated'] and r['A_C_danger'] for r in rows)
    out['two_prior_danger_actual'] = sum(r['same_all'] and r['A_C_danger'] for r in rows)
    return out


def outcomes(rows):
    if not rows:
        return dict(n=0)
    n = len(rows)
    f = [r for r in rows if r['C_next'] is not None]
    return dict(n=n, people=len({r['player'] for r in rows}), elo=float(np.mean([r['elo'] for r in rows])),
                wdls=[sum(r['result'] == y for r in rows) for y in (1, 0, -1)],
                residual=float(np.mean([r['residual'] for r in rows])),
                evaluated=len(f), errors=sum(r['C_next'] for r in f))


def assoc(rows, flag):
    if not rows:
        return None
    c = Cluster([r['player'] for r in rows], n=3000)
    z = np.array([flag(r) for r in rows], float)

    def rate(x, z):
        den = c.weights @ np.bincount(c.idx, weights=z)
        num = c.weights @ np.bincount(c.idx, weights=x*z)
        val = np.divide(num, den, out=np.full(len(num), np.nan), where=(den > 0))
        return np.average(x, weights=z), val

    def diff(x, mask):
        if not (z*mask).sum() or not ((1-z)*mask).sum():
            return None
        a, va = rate(x, z*mask)
        b, vb = rate(x, (1-z)*mask)
        return [float(a-b), *np.nanpercentile(va-vb, [2.5, 97.5]).tolist()]
    wins = np.array([r['result'] == 1 for r in rows], float)
    residual = np.array([r['residual'] for r in rows])
    follow = np.array([r['C_next'] or 0 for r in rows], float)
    played = np.array([r['C_next'] is not None for r in rows], float)
    return {'yes': outcomes([r for r in rows if flag(r)]), 'no': outcomes([r for r in rows if not flag(r)]),
            'win_diff': diff(wins, 1), 'residual_diff': diff(residual, 1), 'next_error_diff': diff(follow, played)}


def report(rows):
    valid = [r for r in rows if r['C_ordinary']]
    multi = [r for r in valid if r['C_ambiguous']]
    choice = [r for r in multi if r['C_safe']]
    demonstrated = [r for r in valid if r['C_safe'] and r['Q_good'] and r['Q_next'] is not None]
    exercises = [r for r in rows if r['Q_ordinary'] and r['Q_good'] and r['Q_next'] is not None]
    return {
        'n': len(rows), 'covered': sum(r['C_covered'] for r in rows),
        'same_budget': comparator(rows),
        'agreement': agreement(multi), 'hazards': danger(valid),
        'query_sound_start': {'n': len(exercises), 'next_errors': sum(r['Q_next'] for r in exercises)},
        'matching_own_preference': assoc(choice, lambda r: r['gate_hit']),
        'observed_twice': assoc(choice, lambda r: r['same_all']),
        'early_error': assoc(demonstrated, lambda r: bool(r['Q_next'])),
        'same_move_later_safe': {k: outcomes([r for r in choice if r['prior_evidence'] == k]) for k in range(3)}
    }


if __name__ == '__main__':
    trials, roots, in_four, before = acquire()
    follow = pull('follow-bank.jsonl')
    screen = Screen(pull('sf-24000-6.jsonl'), pull('legal-90000.jsonl'))
    assert len(screen.strong) == 1688
    rows = list(facts(trials, roots, screen, follow))
    result = {}
    for key, part in [('independent', [r for r in rows if r['player'] not in in_four]), ('all', rows)]:
        z = report(part)
        result[key] = z
        print(key, 'n', z['n'], 'covered', z['covered'])
        print('same budget', z['same_budget'])
        print('agreement', z['agreement'])
        print('veto', z['hazards'])
        print('probe', z['query_sound_start'])
        print('personal', z['matching_own_preference'])
        print('repeated', z['observed_twice'])
    with open('secondary.json', 'w') as f:
        json.dump(result, f, indent=2)
