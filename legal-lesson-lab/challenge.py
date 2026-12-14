"""Score new typed hypotheses on a local matrix without sending game histories."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from compare import paired, softmax
from ideas import parse_plans
from matrix import BASE_MOVE, EXTRA_MOVE, FROZEN
from moves_study import components, facts, slice_db


def assess(plans, db, coefficients):
    if str(db["hash"]) != FROZEN:
        raise ValueError("Matrix uses different primitive features")
    weights = np.asarray(
        [coefficients["components"][k] for k in BASE_MOVE + EXTRA_MOVE], dtype=np.float32
    )
    answers = [dict(predicates=plan.where, direction=plan.forecast) for plan in plans]
    date = db["meta"][:, 2]
    for window, lo, hi in (("earlier", 16, 21), ("later", 22, 31)):
        block = slice_db(db, int((date < lo).sum()), int((date <= hi).sum()))
        x, z, offset, ix = block["x"], block["z"], block["offset"], block["ix"]
        players = block["meta"][:, 0]
        terms = facts(x, z, offset)
        model = softmax(components(x, z, offset) @ weights, offset)
        for result, plan in zip(answers, plans):
            active = np.logical_and.reduce([terms[k] for k in plan.where])
            counts = np.add.reduceat(active.astype(np.int32), offset[:-1])
            informative = (counts > 0) & (counts < np.diff(offset))
            n = int(informative.sum())
            if n < 20 or len(set(players[informative])) < 10:
                result[window] = dict(n=n, status="sparse")
                continue
            observed = active[ix][informative].astype(float)
            expected = np.add.reduceat(active * model, offset[:-1])[informative].astype(float)
            residual = paired(observed, expected, players[informative])
            low, high = residual["interval_95"]
            status = "attract" if low > 0 else "avoid" if high < 0 else "unresolved"
            result[window] = dict(
                n=n,
                status=status,
                selected=int(observed.sum()),
                component_forecast=round(float(expected.sum()), 2),
                residual_pp=round(residual["delta"] * 100, 2),
                interval_pp=[round(v * 100, 2) for v in (low, high)],
            )
    for item in answers:
        tags = {item["earlier"]["status"], item["later"]["status"]}
        reverse = "avoid" if item["direction"] == "attract" else "attract"
        item["decision"] = (
            "contradiction"
            if reverse in tags
            else "check on fresh data"
            if tags == {item["direction"]}
            else "insufficient support"
        )
    return answers


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("plans", type=Path)
    p.add_argument("matrix", type=Path)
    p.add_argument("coefficients", type=Path)
    args = p.parse_args()
    proposals = parse_plans(args.plans.read_text())
    print(
        json.dumps(
            assess(
                proposals, dict(np.load(args.matrix)), json.loads(args.coefficients.read_text())
            ),
            indent=2,
        )
    )
