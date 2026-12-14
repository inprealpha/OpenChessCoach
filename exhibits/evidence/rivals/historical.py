"""Scoring and interval calculations for the scripted answer study."""

import math, random
from statistics import mean


def clip(p):
    return max(1e-6, min(1 - 1e-6, p))


def scores(p, y):
    return (p - y) ** 2, -math.log(clip(p if y else 1 - p))


def summary(rows):
    return {
        name: {
            "brier": round(mean(r[name][0] for r in rows), 6),
            "log": round(mean(r[name][1] for r in rows), 6),
        }
        for name in rows[0]
    }


def interval(deltas, iterations=2000):
    r = random.Random(213)
    values = sorted(sum(r.choices(deltas, k=len(deltas))) / len(deltas) for _ in range(iterations))
    return [
        round(v, 6)
        for v in (mean(deltas), values[int(iterations * 0.025)], values[int(iterations * 0.975)])
    ]
