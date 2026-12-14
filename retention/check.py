"""Recheck tabulations and the within-account shuffle. Python 3.10+, no engine."""
from collections import Counter
import gzip
import json
from pathlib import Path
from random import Random
from statistics import mean

BASE = Path(__file__).resolve().parent


def recovery(groups, rng=None):
    outcomes = []
    for group in groups:
        misses = [row[3] for row in group]
        if rng is not None:
            rng.shuffle(misses)
        if 1 not in misses:
            continue
        targets = group[misses.index(1)][4]
        if targets:
            outcomes.append(1 - misses[targets[0]])
    return outcomes


def inspect(data, expected, stable):
    groups = []
    for series in data:
        selected = [i for i, row in enumerate(series) if not stable or row[2] == row[3]]
        idx = {k: j for j, k in enumerate(selected)}
        groups.append([row[:4] + [[idx[t] for t in row[4] if t in idx]]
                       for k, row in enumerate(series) if k in idx])
    assert len(groups) == expected['players'] == 100
    flat = [row for group in groups for row in group]
    assert len(flat) == expected['n']
    assert sum(row[3] for row in flat) == expected['severe'][0]
    counts = Counter(row[1] for row in flat)
    if not stable:
        assert counts == {0: 937, 1: 575, 2: 57, 3: 129}
        print('Capture codes', dict(sorted(counts.items())))
    for capture, key in [(True, 'severe_if_capture'), (False, 'severe_if_declined')]:
        subset = [r for r in flat if bool(r[1]) == capture]
        assert [sum(r[3] for r in subset), len(subset)] == expected[key][:2]
    for n, key in enumerate(['fixed_split', 'selected_by_one_early_miss', 'selected_by_two_early_misses']):
        a, b = [], []
        for group in groups:
            early = [r[3] for r in group if r[0] <= 10]
            late = [r[3] for r in group if r[0] > 10]
            if early and late and sum(early) >= n:
                a.append(mean(early))
                b.append(mean(late))
        rates = [len(a), round(100 * mean(a), 2), round(100 * mean(b), 2)]
        assert rates == [expected[key][k] for k in ['n', 'before_pct', 'after_pct']]
        print(key, rates)
    observed = recovery(groups)
    assert [sum(observed), len(observed)] == expected['first_later_after_miss'][:2]
    rng = Random(116)
    samples = sorted(mean(recovery(groups, rng)) for _ in range(1000))
    pct = [round(100 * x, 2) for x in (mean(samples), samples[25], samples[975])]
    assert pct == expected['shuffled_pct_mean_lo_hi']
    print('Recovered', sum(observed), 'of', len(observed), 'shuffled mean and central range', pct)


def main():
    results = json.loads((BASE / 'results.json').read_text())
    data = json.loads(gzip.decompress((BASE / 'outcomes.json.gz').read_bytes()))
    for stable, key in [(False, 'higher_depth'), (True, 'agreement_only')]:
        print(key)
        inspect(data, results['in_game_decisions'][key], stable)
    reply = results['opponent_reply']['by_history_size']['20']
    assert reply['players']['any_source'] == 72 and sum(reply['first_later'].values()) == 51
    print('Aggregated reply pairs 72, including 51 in chronological order after two calendar days.')


if __name__ == '__main__':
    main()
