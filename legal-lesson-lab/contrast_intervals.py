"""Descriptive uncertainty for deep-confirmed matches, one source per player."""

from __future__ import annotations

import argparse
import json
import math
import random
import statistics
from pathlib import Path

from overlap import key
from siblings import ORDERS


def wilson(n, d):
    z = 1.95996398454
    p = n / d
    center = (p + z * z / (2 * d)) / (1 + z * z / d)
    delta = z * math.sqrt(p * (1 - p) / d + z * z / (4 * d * d)) / (1 + z * z / d)
    return [round(center - delta, 5), round(center + delta, 5)]


def paired_delta(a, b, n):
    extra = len(a - b)
    missing = len(b - a)
    discord = extra + missing
    exact = min(
        1, 2 * sum(math.comb(discord, i) for i in range(min(extra, missing) + 1)) / 2**discord
    )
    draws = []
    rng = random.Random(2501)
    for _ in range(3000):
        x = 0
        for j in range(n):
            i = rng.randrange(n)
            x += 1 if i < extra else -1 if i < discord else 0
        draws.append(x / n)
    vals = statistics.quantiles(draws, n=40, method="inclusive")
    return dict(
        challenger_only=extra,
        baseline_only=missing,
        both=len(a & b),
        neither=n - len(a | b),
        delta=(extra - missing) / n,
        paired_bootstrap_95=[vals[0], vals[-1]],
        exact_p=exact,
    )


def analyze(screened, passed, n):
    ok = {key(e) + (e["sibling"],) for e in passed}
    hits = {
        p: {key(s) for s in screened if p in s["policies"] and key(s) + (s["sibling"],) in ok}
        for p in ORDERS
    }
    return dict(
        n=n,
        matches={p: dict(n=len(s), wilson_95=wilson(len(s), n)) for p, s in hits.items()},
        paired={
            a + "_vs_" + b: paired_delta(hits[a], hits[b], n)
            for a, b in (("proposal", "near"), ("hybrid", "shallow"), ("hybrid", "double"))
        },
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("screened", type=Path)
    p.add_argument("passed", type=Path)
    p.add_argument("report", type=Path)
    p.add_argument("--n", type=int, default=120)
    args = p.parse_args()
    result = analyze(
        json.loads(args.screened.read_text()), json.loads(args.passed.read_text()), args.n
    )
    args.report.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result["paired"]["hybrid_vs_shallow"]))
