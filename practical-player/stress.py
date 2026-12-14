"""Sensitivity checks. Later outcomes are never used to choose the strength of a history update."""

import numpy as np
from scipy.special import expit
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
import models, check


def summary(d, pred):
    blocks, _ = models.records(d, pred)
    r = {}
    for task in check.TASKS:
        result = check.explain(blocks, task, reps=0)
        r[task] = {
            k: result[k]
            for k in ["n", "positive", "context", "gain", "brier_gain", "own_vs_sham"]
        }
    return r


def earlier_offsets(d, x, k):
    # In each earlier block only, hold out half of the four training folds to fit the update.
    outer = (d.fold != k) & d.early
    pred = {}
    for outcome in ("moved", "severe", "wrong"):
        use = (d.direction != 0) if outcome == "wrong" else np.ones(len(d), dtype=bool)
        pred[outcome] = np.zeros(len(d))
        for inner in [0, 1]:
            training = ((d.player // 5) % 2) == inner
            train = outer & training & use
            test = outer & ~training & use
            model = make_pipeline(
                StandardScaler(),
                LogisticRegression(C=0.1, solver="lbfgs", max_iter=1000),
            )
            model.fit(x[train], d.loc[train, outcome])
            pred[outcome][test] = model.decision_function(x[test]).clip(-8, 8)
    return pred


def validation_offsets(d, players, pred, run, task):
    records = []
    for idx in players:
        i = d.loc[idx]
        early = (i.game < 5 if run == "validation" else i.game < 10).to_numpy()
        rows = np.column_stack(
            [i.moved, i.severe, i.direction, i.clean, i.new_eco]
            + [pred[key][idx] for key in ("moved", "severe", "wrong")]
        )
        effect = check.intercept(rows[early].tolist(), task, 0.35)
        pts = list(check.observations(rows[~early].tolist(), task))
        for y, z, sign in pts:
            records.append((y, z, effect * sign, 1 / len(pts)))
    return np.array(records).T


def learned_update(d, pred):
    # One shared shrinkage multiplier per task, learned on games 1-5 versus 6-10.
    x = models.features(d)
    groups = [g.index.to_numpy() for _, g in d.groupby("player")]
    weights = {key: [] for key in check.TASKS}
    gains = {key: [] for key in check.TASKS}
    for k in range(5):
        inner = earlier_offsets(d, x, k)
        train = [
            g[: np.sum(d.early.to_numpy()[g])]
            for g in groups
            if d.fold.to_numpy()[g[0]] != k
        ]
        test = [g for g in groups if d.fold.to_numpy()[g[0]] == k]
        for task in check.TASKS:
            y, z, h, w = validation_offsets(d, train, inner, "validation", task)
            lo, hi = 0.0, 1.0
            for _ in range(36):
                val = (lo + hi) / 2
                if np.dot(w * h, y - expit(z + val * h)) > 0:
                    lo = val
                else:
                    hi = val
            weights[task].append(val)
            y, z, h, w = validation_offsets(d, test, pred, "test", task)
            loss = np.logaddexp(0, z) - y * z
            new = z + val * h
            gain = loss - (np.logaddexp(0, new) - y * new)
            gains[task].append((float(np.dot(w, gain)), float(w.sum())))
    return {
        t: dict(
            weights=weights[t],
            gain=sum(s for s, n in gains[t]) / sum(n for s, n in gains[t]),
        )
        for t in check.TASKS
    }


def summary_deep(d, high, pred):
    # Retain low-budget context and all early history. Replace only the later labels.
    cols = ["player", "game", "ply"]
    indexed = d.copy()
    indexed["source"] = indexed.index
    a = indexed.merge(high, on=cols, suffixes=["", "_deep"], validate="one_to_one")
    a = a[~a.early]
    key = a.source.to_numpy()
    result = {}
    for label in ["baseline", "deeper"]:
        subset = d[d.early | d.index.isin(key)].copy()
        if label == "deeper":
            subset.loc[key, "severe"] = a.severe_deep.to_numpy()
        ids = subset.index.to_numpy()
        blocks, _ = models.records(
            subset.reset_index(drop=True), {k: v[ids] for k, v in pred.items()}
        )
        result[label] = {
            key: val
            for key, val in check.explain(blocks, "severe", reps=0).items()
            if key in ("players", "n", "positive", "context", "gain")
        }
    return result


def ablation(d, without, full):
    result = {}
    for outcome in ("moved", "severe", "wrong"):
        keep = (~d.early).to_numpy()
        if outcome == "wrong":
            keep = keep & (d.direction.to_numpy() != 0)
        y = d[outcome].to_numpy()
        a, b = without[outcome], full[outcome]
        gain = np.logaddexp(0, a) - np.logaddexp(0, b) - y * (a - b)
        ids = d.player.to_numpy()
        by_player = [
            float(gain[(ids == i) & keep].mean()) for i in np.unique(ids[keep])
        ]
        result[outcome] = dict(
            gain=float(np.mean(by_player)), interval=check.ci(by_player)
        )
    return result


def run(data, high=None):
    d = models.targets(data)
    pred = models.fit(d)
    tests = {}
    removed = models.fit(d, control="no_policy")
    tests["no_maia"] = summary(d, removed)
    tests["value_of_maia"] = ablation(d, removed, pred)
    tests["trees"] = summary(d, models.fit(d, use_trees=True))
    alternative = models.targets(data, threshold=200)
    tests["threshold_200"] = summary(alternative, models.fit(alternative))
    tests["learned"] = learned_update(d, pred)
    near = (d.best >= -200) & (d.acf <= 200)
    tests["later_losses_already_extreme"] = int(
        ((~d.early) & (d.severe == 1) & ~near).sum()
    )
    tests["later_move_score_beats_route_search"] = int(
        ((~d.early) & (d.acf > d.best + 120)).sum()
    )
    tests["median_early_cues"] = float(d[d.early].groupby("player").size().median())
    tests["median_early_decisive"] = float(
        d[d.early].groupby("player").direction.apply(lambda a: (a != 0).sum()).median()
    )
    tests["late_opposite_directions"] = int(
        (
            d[~d.early]
            .groupby("player")
            .direction.apply(lambda a: max(a) == 1 and min(a) == -1)
        ).sum()
    )
    if high is not None:
        tests["deeper_labels"] = summary_deep(d, high, pred)
    return tests
