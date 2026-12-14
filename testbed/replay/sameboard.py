# SPDX-License-Identifier: AGPL-3.0-or-later
"""Compare one more answer on the original board with an answer on the generated board."""
from collections import defaultdict
import json

import numpy as np
from events import stream
from model import board
from trials import grow
from bank import pull
from policy import lookup
from replication import fetch, adjust
from evaluate import Cluster, score
from guard import Screen, pick


def rows():
    groups = {}
    jan = grow(group=groups)
    roots = lookup(jan, pull('priors.jsonl'))
    next(iter(roots.values())).db.update(pull('auxiliary-maia.jsonl'))
    sampled = {t.player for t in jan if t.prefix in roots}
    data = sorted((g for g in stream(15, source=fetch(), group=groups)
                   if g.speed in ('Blitz', 'Classical')), key=lambda g: g.date)
    groups.clear()
    screen = Screen(pull('sf-24000-6.jsonl'), pull('legal-90000.jsonl'))
    for d in range(4, 11):
        records = defaultdict(list)
        for j, g in enumerate(data):
            p = g.moves[:d-1]
            if len(g.moves) <= d or p not in roots:
                continue
            who = g.b if d % 2 else g.w
            records[who, p].append((g.moves[d-1], g.moves[d], j))
        for (who, p), history in records.items():
            if len(history) < 3:
                continue
            r = roots[p]
            a, x, _ = history[0]
            opts = [z for z in r.common if z.r != a and z.quiet and z.prob >= .05]
            if not opts:
                continue
            q = opts[0]
            second, last, test = None, None, None
            for branch, response, j in history[1:]:
                if branch == a:
                    last = (response, j)
                elif second is None:
                    if branch != q.r:
                        break
                    second = (response, j)
                elif branch != q.r:
                    test = (branch, response)
                    break
            if test is None:
                continue
            base = board(p+(a,))
            u = base.parse_san(x).uci()
            v = q.uci[q.san_index(second[0])]
            y = r.get(test[0])
            truth = y.san_index(test[1])
            ask = adjust(q, u).max() <= .5
            result = dict(player=who, independent=who not in sampled, repeat=last is not None, ask=bool(ask))
            if last is not None:
                z = base.parse_san(last[0]).uci()
                forecasts = {
                    'A': adjust(y, u),
                    'latest_A': adjust(y, z),
                    'A_plus_latest_A': adjust(y, u, z),
                    'deduplicate_A': adjust(y, *dict.fromkeys([u, z])),
                    'A_plus_B': adjust(y, u, v),
                }
                result.update(repeat_newer=last[1] > second[1], identical=u == z,
                              scores={k: np.array(score(w, truth)) for k, w in forecasts.items()})
                if (y.prefix in screen.strong and screen.ordinary(y) and len(screen.safe(y)) >= 2):
                    result['safe'] = {k: int(pick(y, screen.safe(y), w) == y.uci[truth])
                                      for k, w in forecasts.items()}
            yield result


def test(data):
    out = dict(n=len(data), people=len({r['player'] for r in data}),
               identical=sum(r['identical'] for r in data), newer=sum(r['repeat_newer'] for r in data))
    if not data:
        return out
    c = Cluster([r['player'] for r in data], n=2500)
    x = {k: np.array([r['scores'][k] for r in data]) for k in data[0]['scores']}
    out['means'] = {k: q.mean(0).tolist() for k, q in x.items()}
    for base, v in x.items():
        if base != 'A_plus_B':
            delta = x['A_plus_B'] - v
            out['A_plus_B minus ' + base] = [c.estimate(delta[:, j]) for j in range(3)]
    band = [r for r in data if 'safe' in r]
    if len(band) >= 10:
        out['safe_count'] = len(band)
        out['safe_hit_rates'] = {k: float(np.mean([r['safe'][k] for r in band])) for k in x}
    return out


if __name__ == '__main__':
    all_rows = list(rows())
    assert len(all_rows) == 2867
    result = {}
    for key, subset in [('independent', [r for r in all_rows if r['independent']]), ('all', all_rows)]:
        matched = [r for r in subset if r['repeat']]
        out = {'supported': len(subset), 'any_repeat': test(matched),
               'repeat_more_recent': test([r for r in matched if r['repeat_newer']]),
               'ambiguous': test([r for r in matched if r['ask']])}
        result[key] = out
        for name, x in out.items():
            if name == 'supported':
                continue
            print(key, name, x['n'], x['people'], 'AB minus deduplicated',
                  np.round(x['A_plus_B minus deduplicate_A'][:2], 4), 'AB minus latest',
                  np.round(x['A_plus_B minus latest_A'][:2], 4), flush=True)
    with open('sameboard.json', 'w') as f:
        json.dump(result, f, indent=2)
