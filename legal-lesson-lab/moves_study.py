"""Secondary action-specific test on January holdout and the following month."""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from itertools import combinations
from pathlib import Path

import numpy as np

from compare import choice_fit, losses, paired, softmax
from ideas import PREDICATES
from matrix import (
    BASE_MOVE,
    EXTRA_MOVE,
    FORECAST,
    FROZEN,
    IDEA_MOVE,
    NAMES,
    PLANS,
    build,
)


def facts(x, z, offset):
    def marker(k):
        return z[:, FORECAST.index(k)].astype(bool)

    flags = dict(
        same_piece=marker("same_piece"),
        standing_capture=marker("standing"),
        fresh=marker("fresh"),
        valuable=marker("valuable"),
        take_back=marker("take_back"),
        queen=marker("queen"),
        in_danger=marker("attacked"),
        stationary=np.repeat(x[:, NAMES.index("stationary")] > 0, np.diff(offset)),
        capture=marker("capture"),
        no_check=~marker("check"),
        exposed_capture=marker("exposed"),
    )
    if set(flags) != set(PREDICATES):
        raise ValueError("Predicate mismatch")
    for name, plan in zip(IDEA_MOVE, PLANS):
        assert np.array_equal(np.logical_and.reduce([flags[m] for m in plan.where]), marker(name))
    return flags


def components(x, z, offset):
    cols = BASE_MOVE + EXTRA_MOVE
    indices = [FORECAST.index(k) for k in cols]
    out = np.ascontiguousarray(z[:, indices], dtype=np.float32)
    out[:, BASE_MOVE.index("fail_if_elite")] = z[:, 0] * np.repeat(
        (x[:, 0] - 1500) / 400, np.diff(offset)
    )
    return out


def auto_terms(flags, p, ix, offset):
    """Six automatic conjunctions ranked by absolute ridge score residual.

    Trained only on the January development split. Include up to four terms,
    just as for the supplied plans, and collapse identical activation sets.
    """
    candidates = []
    seen = set()
    for k in (2, 3, 4):
        for combination in combinations(PREDICATES, k):
            a = np.logical_and.reduce([flags[w] for w in combination])
            if int(a.sum()) < 80:
                continue
            signature = np.packbits(a).tobytes()
            if signature in seen:
                continue
            seen.add(signature)
            mass = np.add.reduceat(p * a, offset[:-1])
            score = float(a[ix].sum() - mass.sum()) / np.sqrt(float(mass @ (1 - mass)) + 5)
            candidates.append((abs(score), combination))
    return [list(terms) for _, terms in sorted(candidates, reverse=True)[:6]], len(candidates)


def augment(x, flags, terms):
    extra = np.column_stack([np.logical_and.reduce([flags[w] for w in expr]) for expr in terms])
    return np.column_stack([x, extra]).astype(np.float32, copy=False)


def slice_db(db, lo, hi):
    off = db["offset"][lo : hi + 1]
    a, b = off[0], off[-1]
    return dict(
        x=db["x"][lo:hi],
        z=db["z"][a:b],
        meta=db["meta"][lo:hi],
        ix=db["ix"][lo:hi] - a,
        offset=off - a,
    )


def fit(db, weights_path):
    if str(db["hash"]) != FROZEN:
        raise ValueError("Proposal hash mismatch")
    train = slice_db(db, 0, int((db["meta"][:, 2] <= 15).sum()))
    frozen = json.loads(Path(weights_path).read_text())
    base = np.array([frozen["components"][k] for k in BASE_MOVE + EXTRA_MOVE], dtype=np.float32)
    enhanced = np.array(
        [frozen["ideas"][k] for k in BASE_MOVE + EXTRA_MOVE + IDEA_MOVE], dtype=np.float32
    )
    x, z, off, ix = train["x"], train["z"], train["offset"], train["ix"]
    comp = components(x, z, off)
    flags = facts(x, z, off)
    p = softmax(comp @ base, off)
    chosen, n = auto_terms(flags, p, ix, off)
    _, w = choice_fit(augment(comp, flags, chosen), off, ix, len(ix))
    return dict(
        factory=dict(terms=[], coef=base.tolist()),
        automatic=dict(terms=chosen, coef=w.tolist(), considered=n),
        proposed=dict(terms=[list(q.where) for q in PLANS], coef=enhanced.tolist()),
    )


def evaluate(db, model):
    x, z, off, ix = db["x"], db["z"], db["offset"], db["ix"]
    who, game, day, y = db["meta"].T
    comp = components(x, z, off)
    flags = facts(x, z, off)
    prob = {}
    losses_by_model = {}
    summary = dict(
        rows=len(who),
        players=len(set(who)),
        games=len(set(game)),
        human_moves={},
        paired={},
        targets={},
        proposed_directions={},
    )
    for key, item in model.items():
        features = augment(comp, flags, item["terms"]) if item["terms"] else comp
        weights = np.asarray(item["coef"], dtype=np.float32)
        p = softmax(features @ weights, off)
        del features
        prob[key] = p
        nll = -np.log(np.maximum(p[ix], 1e-20))
        peak = np.maximum.reduceat(p, off[:-1])
        ties = p == np.repeat(peak, np.diff(off))
        split = ties[ix] / np.add.reduceat(ties.astype(float), off[:-1])
        losses_by_model[key] = nll
        summary["human_moves"][key] = dict(nll=float(nll.mean()), split_top1=float(split.mean()))
    for name in ("factory", "automatic"):
        summary["paired"][f"proposed_vs_{name}"] = paired(
            losses_by_model["proposed"], losses_by_model[name], who
        )
    for h, idea in zip(IDEA_MOVE, PLANS):
        mark = z[:, FORECAST.index(h)]
        count = np.add.reduceat(mark.astype(np.int32), off[:-1])
        informative = (count > 0) & (count < np.diff(off))
        if informative.any():
            label = mark[ix][informative].astype(float)
            expected = np.add.reduceat(prob["factory"] * mark, off[:-1])[informative].astype(float)
            residual = paired(label, expected, who[informative])
            low, high = residual["interval_95"]
            sign = "attract" if low > 0 else "avoid" if high < 0 else "unresolved"
            summary["proposed_directions"][h] = dict(
                exposures=int(informative.sum()),
                chosen=int(label.sum()),
                component_expectation=float(expected.sum()),
                forecast=idea.forecast,
                residual=residual,
                observed_sign=sign,
            )
        act = mark * z[:, 0]
        possible = np.add.reduceat(act.astype(np.int32), off[:-1]) > 0
        if not possible.any():
            continue
        selected = act[ix][possible]
        masses = {
            key: np.add.reduceat(p * act, off[:-1])[possible].astype(float)
            for key, p in prob.items()
        }
        outcome = {k: losses(v, selected) for k, v in masses.items()}
        summary["targets"][h] = dict(
            exposures=int(possible.sum()),
            players=len(set(who[possible])),
            matching_misses=int(selected.sum()),
            misses=int(y[possible].sum()),
            expected={k: float(v.sum()) for k, v in masses.items()},
            nll={k: float(v.mean()) for k, v in outcome.items()},
            paired={
                f"proposed_vs_{k}": paired(outcome["proposed"], outcome[k], who[possible])
                for k in ("factory", "automatic")
            },
        )
    return summary


def main(args):
    t = time.perf_counter()
    if args.month == "jan":
        db = dict(np.load(args.data))
        model = fit(db, args.weights)
        Path(args.frozen).write_text(json.dumps(model, indent=2) + "\n")
        test = slice_db(db, int((db["meta"][:, 2] < 22).sum()), len(db["x"]))
    else:
        model = json.loads(Path(args.frozen).read_text())
        test = build(args.data)
    scores = evaluate(test, model)
    scores.update(
        month=args.month,
        seconds=round(time.perf_counter() - t, 2),
        specification_sha256=hashlib.sha256(Path(args.frozen).read_bytes()).hexdigest(),
    )
    Path(args.report).write_text(json.dumps(scores, indent=2, allow_nan=False) + "\n")
    print("Scored", scores["rows"], "decisions.", scores["human_moves"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("month", choices=("jan", "feb"))
    ap.add_argument("data")
    ap.add_argument("frozen")
    ap.add_argument("report")
    ap.add_argument("--weights", default="results/coefficients.json")
    main(ap.parse_args())
