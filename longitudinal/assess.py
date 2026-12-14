# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for offline replay of counts only.
"""Count forecast tables and paired estimates for games sharing accounts."""
from typing import NamedTuple

import numpy as np


class Bucket(NamedTuple):
    probability: np.ndarray
    selected: list


class Table:
    def __init__(self, models):
        self.models = models
        self.buckets = []
        self.rows = 0
        self.games = []
        self.row = []

    def add(self, actions, p, games):
        assert p.shape == (len(self.models), len(actions))
        assert np.all(p > 0) and np.allclose(p.sum(axis=1), 1.)
        selected = sorted({actions[g.answer] for g in games})
        lookup = {j: self.rows + i for i, j in enumerate(selected)}
        self.buckets.append(Bucket(p, selected))
        self.rows += len(selected)
        for g in games:
            self.games.append(g)
            self.row.append(lookup[actions[g.answer]])

    def finalize(self):
        self.row = np.array(self.row, dtype=int)


def stable_counts(v):
    return (v + .1) / (v.sum() + .1 * len(v))


def decision_metrics(table):
    blocks = []
    for bucket in table.buckets:
        p = bucket.probability
        selected = np.array(bucket.selected)
        observed = p[:, selected].T
        hit = selected[:, None] == p.argmax(axis=1)
        q = dict(bits=-np.log2(observed), top1=hit.astype(float),
                 brier=1 + np.square(p).sum(axis=1)[None, :] - 2 * observed)
        blocks.append(q)
    result = {k: np.concatenate([b[k] for b in blocks], axis=0) for k in blocks[0]}
    assert all(len(a) == table.rows for a in result.values())
    return result


class Sample:
    def __init__(self, table, keep):
        self.row = table.row[keep]
        self.count = np.bincount(self.row, minlength=table.rows)
        self.n = len(self.row)
        self.w = np.fromiter((g.white for g in table.games), dtype=np.int64)[keep]
        self.b = np.fromiter((g.black for g in table.games), dtype=np.int64)[keep]
        assert np.all(self.w != self.b)
        ordered = (np.minimum(self.w, self.b) << 32) + np.maximum(self.w, self.b)
        self.pairs = np.unique(ordered, return_inverse=True)[1]
        self.length = int(max(self.w.max(), self.b.max()) + 1)

    def uncertainty(self, value, scores):
        influence = scores[self.row]
        accounts = (np.bincount(self.w, influence, minlength=self.length)
                    + np.bincount(self.b, influence, minlength=self.length))
        dyads = np.bincount(self.pairs, influence)
        variance = float(accounts @ accounts - dyads @ dyads)
        width = 1.959963984540054 * np.sqrt(max(variance, 0))
        return dict(estimate=float(value), ci95=[float(value - width), float(value + width)]
                    if variance >= -1e-13 else None)

    def mean(self, v):
        return float(self.count @ v / self.n)

    def contrast(self, v):
        mu = self.mean(v)
        return self.uncertainty(mu, (v - mu) / self.n)


def compare(table, values, keep):
    if not np.any(keep):
        return dict(n=0)
    sample = Sample(table, keep)
    fields = ('bits', 'top1', 'brier')
    metrics = {model: {k: sample.mean(values[k][:, j]) for k in fields}
               for j, model in enumerate(table.models)}
    deltas = {k: sample.contrast(values[k][:, 1] - values[k][:, 0]) for k in fields}
    return dict(n=sample.n, metrics=metrics, paired={'table_counts-full_table': deltas})
