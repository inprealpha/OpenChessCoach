"""Temporal comparison of move forecasts, position classifiers and proposed tests."""

from __future__ import annotations

import argparse
import json
import math
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit, logit
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression

from matrix import (
    ADDED,
    BASE_MOVE,
    CORE,
    EXTRA_MOVE,
    FORECAST,
    FROZEN,
    IDEA_MOVE,
    NAMES,
    NOISE,
)

EPS = 1e-6


def clipped(p):
    return np.clip(p, EPS, 1 - EPS)


def losses(p, y):
    p = clipped(p)
    return -y * np.log(p) - (1 - y) * np.log1p(-p)


def score(p, y):
    k = max(1, int(len(p) * 0.1))
    high = np.argsort(-p, kind="stable")[:k]
    return dict(
        n=len(y),
        log_loss=float(np.mean(losses(p, y))),
        brier=float(np.mean((p - y) ** 2)),
        mean_risk=float(np.mean(p)),
        high_decile_rate=float(y[high].mean()),
        high_decile_n=k,
    )


def paired(a, b, players, draws=3000):
    """Bootstrap by player, preserving within-player encounters."""
    _, inv = np.unique(players, return_inverse=True)
    num = np.bincount(inv, weights=a - b)
    denom = np.bincount(inv)
    rng = np.random.default_rng(807)
    samples = []
    for _ in range(math.ceil(draws / 50)):
        ix = rng.integers(len(denom), size=(50, len(denom)))
        samples.extend(num[ix].sum(axis=1) / denom[ix].sum(axis=1))
    return dict(
        delta=float(np.mean(a - b)),
        interval_95=np.percentile(samples[:draws], [2.5, 97.5]).tolist(),
        clusters=len(denom),
        draws=draws,
    )


def softmax(a, offset):
    count = np.diff(offset)
    maxima = np.maximum.reduceat(a, offset[:-1])
    e = np.exp(a - np.repeat(maxima, count))
    return e / np.repeat(np.add.reduceat(e, offset[:-1]), count)


def choice_fit(x, offset, ix, nfit):
    """Ridge conditional logit, normalized separately on each legal move set."""
    train = np.ascontiguousarray(x[: offset[nfit]], dtype=np.float32)
    take = ix[:nfit]
    slots = offset[: nfit + 1]

    def objective(w):
        p = softmax(train @ w.astype(np.float32), slots)
        loss = -np.log(np.maximum(p[take], 1e-30)).sum(dtype=np.float64)
        p[take] -= 1
        grad = train.T @ p
        return loss + 2.5 * (w @ w), grad.astype(np.float64) + 5 * w

    fit = minimize(
        objective,
        np.zeros(x.shape[1]),
        jac=True,
        method="L-BFGS-B",
        options={"maxiter": 140, "ftol": 2e-8},
    )
    if not fit.success:
        raise RuntimeError(fit.message)
    pred = softmax(x @ fit.x.astype(np.float32), offset)
    return pred, fit.x


def stack(parts, y, cal):
    x = np.column_stack([logit(clipped(v)) for v in parts])
    m = LogisticRegression(C=1.0, max_iter=800, tol=1e-8)
    m.fit(x[cal], y[cal])
    return m.predict_proba(x)[:, 1]


def rate_correction(train, players, y, p):
    n = players.max() + 1
    errors = np.bincount(players[train], weights=y[train] - p[train], minlength=n)
    info = np.bincount(players[train], weights=(p * (1 - p))[train], minlength=n)
    return expit(logit(clipped(p)) + errors[players] / (info[players] + 2.5))


def subgroup(p, observed, eligible, fit, test, who, day, game_ids):
    """Do personal residuals in this narrow situation predict a later event?

    Freeze evidence before the test days. A repeated miss names a played
    action, never the player's presumed reason for choosing it.
    """
    prior = eligible & fit
    later = eligible & test
    freq = Counter(who[prior])
    misses = Counter(who[prior & (observed == 1)])
    days = defaultdict(set)
    games = defaultdict(set)
    for pid, dt, g in zip(who[prior], day[prior], game_ids[prior]):
        days[pid].add(dt)
        games[pid].add(g)
    gate = {
        k
        for k, v in freq.items()
        if v >= 4 and len(days[k]) >= 3 and len(games[k]) >= 4 and misses[k] >= 2 and v > misses[k]
    }
    applicable = later & np.isin(who, list(gate))

    def report(mask):
        if not mask.any():
            return dict(n=0)
        personal = rate_correction(prior, who, observed, p)
        return dict(
            n=int(mask.sum()),
            people=len(set(who[mask])),
            observed=int(observed[mask].sum()),
            predicted=float(p[mask].sum()),
            population=score(p[mask], observed[mask])["log_loss"],
            personal=score(personal[mask], observed[mask])["log_loss"],
        )

    return dict(
        exposures=int(prior.sum()),
        failures=int(observed[prior].sum()),
        people=len(freq),
        four_or_more=sum(n >= 4 for n in freq.values()),
        repeated_misses=len(gate),
        future_all=report(later),
        future_qualified=report(applicable),
    )


def main(path, result, coefficients):
    start = time.perf_counter()
    db = np.load(path)
    if str(db["hash"]) != FROZEN:
        raise ValueError("The proposal file changed after measurement")
    player, game, day, y = db["meta"].T
    pos = db["x"].astype(np.float64)
    z = db["z"]
    ix, offset = db["ix"], db["offset"]
    train = day <= 15
    fit_count = int(train.sum())
    cal = (day >= 16) & (day <= 18)
    val = (day >= 19) & (day <= 21)
    test = day >= 22
    if not all(m.any() for m in (train, cal, val, test)) or np.any(np.diff(day) < 0):
        raise ValueError("Expected chronological training, calibration, selection, test blocks")
    parts = {}
    report = dict(
        plan_sha256=FROZEN,
        candidates=len(z),
        splits=parts,
        recurring_test_players=len(set(player[train]) & set(player[test])),
        test_rows_with_train=int(np.isin(player[test], np.unique(player[train])).sum()),
    )
    for name, mask in zip(("fit", "calibrate", "select", "test"), (train, cal, val, test)):
        parts[name] = dict(
            rows=int(mask.sum()),
            people=len(set(player[mask])),
            games=len(set(game[mask])),
            miss=int(y[mask].sum()),
            rate=float(y[mask].mean()),
        )
    all_p = {}
    all_p["constant"] = np.full(len(y), y[train].mean())
    all_p["personal_rate"] = rate_correction(train, player, y, all_p["constant"])
    weight_db = {}
    choice_metrics = {}
    human_mass = {}
    for kind, extra, more in (
        ("core", (), False),
        ("components", (), True),
        ("ideas", IDEA_MOVE, True),
        ("placebo", NOISE, True),
    ):
        features = list(CORE)
        if more:
            features += ADDED
        features.extend(f"{h}_{s}" for h in extra for s in ("n", "risk"))
        x = pos[:, [NAMES.index(k) for k in features]]
        hgb = HistGradientBoostingClassifier(
            max_iter=90,
            max_leaf_nodes=15,
            min_samples_leaf=55,
            learning_rate=0.07,
            l2_regularization=4,
            max_bins=127,
            early_stopping=False,
            random_state=7,
        )
        hgb.fit(x[train], y[train])
        g = hgb.predict_proba(x)[:, 1]
        all_p[f"position_{kind}"] = g
        names = BASE_MOVE + (EXTRA_MOVE if more else ()) + extra
        col = [FORECAST.index(k) for k in names]
        move_x = np.ascontiguousarray(z[:, col], dtype=np.float32)
        move_x[:, BASE_MOVE.index("fail_if_elite")] = z[:, 0] * np.repeat(
            (pos[:, 0] - 1500) / 400, np.diff(offset)
        )
        p, w = choice_fit(move_x, offset, ix, fit_count)
        del move_x
        # A move distribution and an observed action are different variables.
        c = np.add.reduceat(p * z[:, 0], offset[:-1]).astype(np.float64)
        all_p[f"choice_{kind}"] = c
        top = np.maximum.reduceat(p, offset[:-1])
        choice_metrics[kind] = dict(
            test_move_log_loss=float(-np.log(p[ix[test]]).mean()),
            test_top1_including_ties=float((p[ix[test]] == top[test]).mean()),
        )
        weight_db[kind] = dict(zip(names, w.tolist()))
        human_mass[kind] = p
        combined = stack([g, c], y, cal)
        all_p[f"combined_{kind}"] = combined
        all_p[f"personal_{kind}"] = rate_correction(train, player, y, combined)
    report["test_move_forecasts"] = choice_metrics
    report["selection_log_loss"] = {
        k: float(np.mean(losses(p[val], y[val]))) for k, p in all_p.items()
    }
    val_loss = report["selection_log_loss"]
    strong = min([k for k in all_p if not k.endswith(("_ideas", "_placebo"))], key=val_loss.get)
    candidate = min([k for k in all_p if k.endswith("_ideas")], key=val_loss.get)
    report.update(selected=dict(baseline=strong, augmented=candidate))
    report["test_scores"] = {k: score(p[test], y[test]) for k, p in all_p.items()}
    pairs = [
        (candidate, strong),
        ("choice_ideas", "choice_components"),
        ("position_ideas", "position_components"),
        ("combined_ideas", "combined_components"),
        ("personal_ideas", "personal_components"),
        ("choice_components", "choice_core"),
        ("combined_placebo", "combined_components"),
        ("personal_components", "combined_components"),
    ]
    report["paired_log_loss"] = {
        f"{a} vs {b}": paired(
            losses(all_p[a][test], y[test]), losses(all_p[b][test], y[test]), player[test]
        )
        for a, b in dict.fromkeys(pairs)
    }
    report["hypotheses"] = {}
    for h in IDEA_MOVE:
        f = z[:, FORECAST.index(h)]
        possible = pos[:, NAMES.index(h + "_risk")] > 0
        eligible = possible & test
        take_loss = f[ix] * y
        risk_mass = {
            k: np.add.reduceat(p * f * z[:, 0], offset[:-1]).astype(np.float64)
            for k, p in human_mass.items()
        }
        report["hypotheses"][h] = dict(
            available=int(eligible.sum()),
            all_misses=int(y[eligible].sum()),
            matching_misses=int(take_loss[eligible].sum()),
            all_miss_rate=float(y[eligible].mean()),
            outside_rate=float(y[test & ~possible].mean()),
            expected_matching={k: float(v[eligible].sum()) for k, v in risk_mass.items()},
            gated=subgroup(
                risk_mass["ideas"], take_loss, possible, day <= 21, test, player, day, game
            ),
        )
    report["runtime_seconds"] = round(time.perf_counter() - start, 3)
    Path(result).write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    Path(coefficients).write_text(json.dumps(weight_db, indent=2, allow_nan=False) + "\n")
    print(json.dumps(dict(selected=report["selected"], seconds=report["runtime_seconds"])))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("matrix")
    ap.add_argument("report")
    ap.add_argument("weights")
    args = ap.parse_args()
    main(args.matrix, args.report, args.weights)
