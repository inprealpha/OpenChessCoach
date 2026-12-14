# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for offline replay of counts only.
"""Reproduce the table-only contrasts on first visits in February and April."""
import argparse
from collections import Counter, defaultdict
from pathlib import Path

import chess
import numpy as np

from assess import Table, compare, decision_metrics, stable_counts
from check import compare_saved
import fresh
from inference import first, mean_score
from memory_rule import predict, PRIOR_STRENGTH
import nearby

WEIGHT = 0.41542994645036957
MODELS = ('full_table', 'table_counts')


def forecast(full, actions, prior):
    """Forecast with and without the personal update before observing the new move."""
    own = np.bincount([actions[h.answer] for h in prior], minlength=len(actions))
    assert np.all(own <= full)
    table = stable_counts(full - own)
    latest = actions[prior[-1].answer] if prior else None
    common = int(own.argmax()) if prior else None
    personal = ((PRIOR_STRENGTH * table + own) / (PRIOR_STRENGTH + own.sum())
                if prior else table)
    return np.stack([stable_counts(full), personal]), [latest, common]


def prepare(other, months):
    output = Table(MODELS)
    choices = []
    earlier, later = months
    for fen, group in other.items():
        b = chess.Board(fen)
        actions = {m: i for i, m in enumerate(sorted(b.san(m).encode() for m in b.legal_moves))}
        train = [g for g in group if g.month == earlier]
        full = np.bincount([actions[g.answer] for g in train], minlength=len(actions))
        prior = defaultdict(list)
        for h in train:
            prior[h.white].append(h)
        test = first(g for g in group if g.month == later)
        paths = defaultdict(list)
        for g in test:
            paths[g.path].append(g)
        for games in paths.values():
            blocks = []
            unseen = []
            for g in games:
                if prior[g.white]:
                    blocks.append([g])
                else:
                    unseen.append(g)
            if unseen:
                blocks.append(unseen)
            for block in blocks:
                old = prior[block[0].white]
                p, predictions = forecast(full, actions, old)
                output.add(actions, p, block)
                for g in block:
                    choices.append([-1 if m is None else int(m == actions[g.answer])
                                    for m in predictions])
    output.finalize()
    assert len(output.games) == len(choices)
    return output, np.array(choices)


def verify_rule(other, table, metrics, months):
    """Check the stand-alone count forecaster independently against the vectorized predictions."""
    tags = {}
    count = 0
    for fen, group in other.items():
        b = chess.Board(fen)
        legal = sorted(b.san(m) for m in b.legal_moves)
        old = defaultdict(list)
        public = Counter()
        for g in group:
            if g.month == months[0]:
                old[g.white].append(g)
                public[g.answer.decode()] += 1
                count += 1
        for g in first(h for h in group if h.month == months[1]):
            prior = old[g.white]
            own = Counter(h.answer.decode() for h in prior)
            forecast = predict(legal, public - own, own)
            choice = g.answer.decode()
            tags[id(g)] = (len(prior), bool(prior) and all(h.black != g.black for h in prior),
                           bool(prior) and all(h.path != g.path for h in prior),
                           -np.log2(forecast[choice]), int(next(iter(forecast)) == choice))
    assert len(tags) == len(table.games)
    n, no_opponent, changed, bits, hit = np.asarray([tags[id(g)] for g in table.games]).T
    index = table.models.index('table_counts')
    np.testing.assert_allclose(bits, metrics['bits'][table.row, index], rtol=0, atol=1e-12)
    np.testing.assert_allclose(hit, metrics['top1'][table.row, index], rtol=0, atol=0)
    return count, n, no_opponent.astype(bool), changed.astype(bool)


def compare_sample(table, metrics, choices, keep, validation):
    report = compare(table, metrics, keep)
    if not report['n']:
        return report
    games = [table.games[i] for i in np.nonzero(keep)[0]]
    q = table.models.index('table_counts')
    if validation:
        frequencies = Counter(g.white for g in games)
        report['white_accounts'] = len(frequencies)
        report['black_accounts'] = len({g.black for g in games})
        values = metrics['bits'][table.row[keep]]
        differences = values[:, q] - values[:, table.models.index('full_table')]
        report['equal_white_bits'] = float(sum(v / frequencies[g.white]
                                              for v, g in zip(differences, games)) / len(frequencies))
    report['copy'] = {}
    for j, key in enumerate(('latest', 'common')):
        mask = keep & (choices[:, j] >= 0)
        subset = [table.games[i] for i in np.nonzero(mask)[0]]
        copy = {'n': len(subset)}
        if subset:
            scores = choices[mask, j]
            copy.update(hits=int(scores.sum()), fraction=mean_score(subset, scores))
            if validation:
                advantage = metrics['top1'][table.row[mask], q] - scores
                copy['personal_count_minus_copy'] = mean_score(subset, advantage)
        report['copy'][key] = copy
    return report


def evaluate(other, files, months):
    assert (1 - WEIGHT) / WEIGHT == PRIOR_STRENGTH
    validation = months == (3, 4)
    table, choices = prepare(other, months)
    metrics = decision_metrics(table)
    count, n, no_opponent, changed = verify_rule(other, table, metrics, months)
    samples = dict(first=n >= 0, first_revisits=n > 0, first_none=n == 0,
                   first_one=n == 1, first_several=n > 1)
    if validation:
        samples.update(new_opponent=no_opponent, different_orders=changed)
    results = {key: compare_sample(table, metrics, choices, keep, validation)
               for key, keep in samples.items()}
    early, late = ('march', 'april') if validation else ('january', 'february')
    report = dict(weight=WEIGHT, prior_strength=PRIOR_STRENGTH, boards=len(other),
                  results=results, files=files)
    report[early] = count
    report[late] = sum(g.month == months[1] for group in other.values() for g in group)
    return report


def replay(local, months):
    validation = months == (3, 4)
    digests = fresh.VALIDATION if validation else fresh.DIGESTS
    files, _, other = fresh.sample(local, months, digests)
    report = evaluate(other, files, months)
    compare_saved('validation' if validation else 'simple', report)
    if not validation:
        compare_saved('nearby', nearby.run(other))
    firsts = report['results']['first']
    print('Verified', firsts['n'], 'first visits and all saved comparisons for', months)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--local', type=Path, required=True)
    parser.add_argument('--period', choices=('february', 'april', 'both'), default='both')
    args = parser.parse_args()
    if args.period in ('february', 'both'):
        replay(args.local, (1, 2))
    if args.period in ('april', 'both'):
        replay(args.local, (3, 4))
