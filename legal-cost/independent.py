"""Independent audit of sanitized score rows. Python 3.9+, standard library only.

Run python3 independent.py scores.json december.json. Adjacent *-10.json and *-14.json
files are optional. Output is one JSON record per block and grading budget.
"""
import json
from math import tanh
from pathlib import Path
import sys


def order(v):
    if isinstance(v, int):
        return (0, v)
    m = int(v[1:])
    return (1 if m > 0 else -1, -m)


def cp(v, secondary=False):
    if isinstance(v, int):
        return v
    m = int(v[1:])
    return (1 if m > 0 else -1) * (10000 if secondary else 2100 - 100 * min(abs(m), 10))


def chance(v):
    return tanh(0.00184104 * max(-1000, min(cp(v), 1000)))


def evaluate(r, depth):
    n = len(r[1])
    s = r[depth]
    best = max(s, key=order)
    high = max(range(n), key=lambda j: order(s[j]))
    # Labels are independent. A material loss can matter even at saturated chances.
    labels = []
    for i, v in enumerate(s[:n]):
        top = v == best or i in r[5]
        loss = 0 if top else chance(best) - chance(v)
        floor = not top and order(v)[0] != 1 and cp(best) - cp(v) >= 300
        labels.append(dict(bad=loss >= .2 or floor, sound=loss < .1 and not floor,
                           chance_bad=loss >= .2, blunder=loss >= .3,
                           fall=cp(v, True) <= -200 and cp(s[high], True) >= -50))
    assert labels[high]['bad'] == all(x['bad'] for x in labels)
    assert labels[high]['sound'] == any(x['sound'] for x in labels)
    for x in labels:
        x.update(avoidable=x['bad'] and not labels[high]['bad'],
                 sound_alternative=x['bad'] and labels[high]['sound'],
                 floor_only=x['bad'] and not x['chance_bad'],
                 already_lost=x['bad'] and cp(best, True) <= -200)
    return labels, high, cp(best, True) >= -50 and cp(s[high], True) <= -200


def policies(i, r, ranks):
    pick = dict(first=0, actual=max(0, r[2]), cheap=r[3], maia=r[4],
                shallow=max(range(len(r[1])), key=lambda j: order(r[6][j])))
    for depth, entries in ranks.items():
        rank, index = entries.get(i, (-1, -1))
        pick['list'+depth] = max(index, 0)
        pick['top'+depth] = index if rank == 0 else 0
    return pick


def paired(reference, selected):
    return [sum(a and not b for a, b in zip(reference, selected)),
            sum(b and not a for a, b in zip(reference, selected))]


def summarize(block, rows, ranks, depth):
    choices = [(i, r) for i, r in rows if len(r[1]) > 1]
    assert (len(rows), len(choices)) == (block['positive'], block['choice'])
    assert sum(len(r[depth]) for _, r in rows) == block['legalOnPositive']
    assert all(len(r[6]) == len(r[7]) == len(r[8]) >= len(r[1]) > 0 and
               -2 <= r[2] < len(r[1]) and all(0 <= j < len(r[1]) for j in r[3:5])
               for _, r in rows)
    forced = sum(evaluate(r, depth)[0][0]['bad'] for _, r in rows if len(r[1]) == 1)
    grades, high, king_only = zip(*(evaluate(r, depth) for _, r in choices))
    low = [evaluate(r, 7)[0] for _, r in choices]
    picks = [policies(i, r, ranks) for i, r in choices]
    summary = dict(choice=len(choices), single_bad=forced, king_only_hold=sum(king_only),
                   unavoidable=sum(g[h]['bad'] for g, h in zip(grades, high)),
                   expected_uniform_bad=sum(sum(x['bad'] for x in g)/len(g) for g in grades))
    first = [g[0] for g in grades]
    for name in picks[0]:
        indices = [p[name] for p in picks]
        selected = [g[j] for g, j in zip(grades, indices)]
        prev = [g[j]['bad'] for g, j in zip(low, indices)]
        counts = {label: sum(x[label] for x in selected) for label in selected[0]}
        for label in ['bad', 'chance_bad', 'fall']:
            counts[label+'_prevented_new'] = paired([x[label] for x in first], [x[label] for x in selected])
        counts['changed'] = sum(j != 0 for j in indices)
        counts['king_played_bad'] = sum(x['bad'] for x, (_, r) in zip(selected, choices) if r[2] == -1)
        counts['capture_bad'] = sum(x['bad'] and r[1][j] for x, (_, r), j in zip(selected, choices, indices))
        counts['bad_both'] = sum(x['bad'] and y for x, y in zip(selected, prev))
        counts['agree_16384'] = sum(x['bad'] == y for x, y in zip(selected, prev))
        counts['all_bad'] = counts['bad'] + forced
        counts['pct_choice'] = round(100 * counts['bad']/len(choices), 2)
        counts['pct_positive'] = round(100 * counts['all_bad']/len(rows), 2)
        counts['per_1000_returns'] = round(1000 * counts['all_bad']/block['returns'], 2)
        if name.startswith('list'):
            other = 'top' + name[4:]
            counts['extra_prevented_new'] = paired([g[p[other]]['bad'] for g,p in zip(grades,picks)],
                                                   [x['bad'] for x in selected])
        summary[name] = counts
    for d, mapping in ranks.items():
        summary['fallback'+d] = sum(mapping[i][0] == -1 for i, _ in choices)
        summary['fallback_top'+d] = sum(mapping[i][0] != 0 for i, _ in choices)
    return summary


def main(path):
    data = json.loads(path.read_text())
    assert data['budgets'] == [2048, 16384, 65536]
    rows, ranks = data['rows'], {}
    assert len(rows) == sum(b['positive'] for b in data['blocks'])
    for d in ['10', '14']:
        other = path.with_name(path.stem + '-' + d + '.json')
        if other.exists():
            entries = json.loads(other.read_text())['output']
            lookup = {i: (rank, j) for i, rank, j in entries}
            assert len(lookup) == len(entries)
            assert set(lookup) == {i for i, r in enumerate(rows) if len(r[1]) > 1}
            assert all((rank, j) == (-1, -1) or
                       (0 <= rank < 5 and 0 <= j < len(rows[i][1]) and rows[i][2] != -2)
                       for i, (rank, j) in lookup.items())
            ranks[d] = lookup
    for b, block in enumerate(data['blocks']):
        subset = [(i, r) for i, r in enumerate(rows) if r[0] == b]
        for depth in [7, 8]:
            print(json.dumps(dict(file=path.name, block=b, budget=data['budgets'][depth-6],
                                  **summarize(block, subset, ranks, depth))))


if __name__ == '__main__':
    for f in sys.argv[1:]:
        main(Path(f))
