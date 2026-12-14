"""A second, independent challenge to broad move-count transfer."""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
from forecast import Population, Scores, TRAIN, add_prior, elo
from source import parse

HORIZONS = ("2013-03", "2013-05")


def adjusted(pool, observation, expectation, actual, cautious):
    reweighted = {}
    for move, p in pool.items():
        ratio = (observation[move] + 1) / (expectation[move] + 1)
        if cautious:
            ratio = min(2., max(.5, math.sqrt(ratio)))
        reweighted[move] = p * ratio
    return reweighted[actual] / sum(reweighted.values()), int(max(reweighted, key=reweighted.get) == actual)


def run():
    ids = {}
    training, poses, origin = parse(IDs=ids, windows=True)
    generator = Population(training, poses)
    observed = defaultdict(Counter)
    expected = defaultdict(Counter)
    earlier = set()
    for day in range(1, TRAIN + 1):
        for user, side, rating, pace, _, _, pos, chosen, _ in training[day]:
            base, _ = generator.get(pos, rating, pace, side, 4)
            observed[user, side][chosen] += 1
            expected[user, side].update(base)
            earlier.add((user, pos))
    results = {}
    print("Frozen", origin["eligible"], flush=True)
    for month in HORIZONS:
        test, poses, stats = parse(month, ids, poses, windows=True)
        metrics = Scores(("pool", "raw", "ratio", "cautious_ratio"))
        for day in range(1, 32):
            for user, side, rating, pace, _, _, pos, actual, _ in test[day]:
                obs = observed[user, side]
                n = sum(obs.values())
                if n < 4 or (user, pos) in earlier:
                    continue
                prior, best = generator.get(pos, rating, pace, side, 4)
                legal = {m: c for m, c in obs.items() if m in prior}
                pmf = [(prior[actual], int(best == actual)), add_prior(prior, best, legal, actual)]
                for cautious in (False, True):
                    pmf.append(adjusted(prior, obs, expected[user, side], actual, cautious))
                groups = ["all", "elo" + str(elo(rating)), "4_to_19" if n < 20 else "20plus"]
                metrics.add(groups, user, [p for p, _ in pmf], [x for _, x in pmf])
        report = metrics.results()
        print(month, report["all"], flush=True)
        results[month] = {"source_prefix_sha256": stats["source_sha256"],
                          "records": stats["seen"], "groups": report}
    return results


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--out", type=Path, default=Path("transfer-results.json"))
    path = args.parse_args().out
    path.write_text(json.dumps(run(), indent=2) + "\n")
