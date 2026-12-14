"""Re-evaluate every observed matched check, including unstable rejections."""

import argparse
import json
import time
from collections import Counter
from pathlib import Path

from certify import finish
from engine import Engine
from siblings import ORDERS


def evaluate(items, sf):
    passed = []
    counts = {k: Counter() for k in ORDERS}
    reasons = Counter()
    start = time.perf_counter()
    for item in items:
        if not item["retains"]:
            continue
        for k in item["policies"]:
            counts[k]["screened"] += 1
        try:
            ex = finish(item, sf)
        except ValueError as exc:
            reasons[str(exc)] += 1
            continue
        passed.append(ex)
        for k in item["policies"]:
            counts[k]["passed"] += 1
    return dict(
        engine=sf.name,
        unique_screened=sum(x["retains"] for x in items),
        unique_passed=len(passed),
        policies=counts,
        rejected=reasons,
        seconds=round(time.perf_counter() - start, 3),
    ), passed


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("items")
    ap.add_argument("results")
    ap.add_argument("vetted")
    ap.add_argument("--engine")
    args = ap.parse_args()
    examples = json.loads(Path(args.items).read_text())
    with Engine(args.engine) as sf:
        counts, selected = evaluate(examples, sf)
    Path(args.results).write_text(json.dumps(counts, indent=2) + "\n")
    Path(args.vetted).write_text(json.dumps(selected, indent=2) + "\n")
    print(json.dumps(counts))
