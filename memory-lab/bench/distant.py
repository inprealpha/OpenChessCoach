"""Secondary out-of-month checks. No raw names or account-level scores are saved."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
from forecast import Population, Personal, Scores, TRAIN, add_prior, evaluate_castling
from source import parse

HORIZONS = ("2013-02", "2013-04", "2013-07", "2014-01")


def moves(test, population, exact):
    methods = ("pool", "last", "counts", "one_then_counts", "half_weight")
    scores = Scores(methods)
    for day in range(1, 32):
        for u, side, rating, pace, pos1, move1, pos4, move4, _ in test[day]:
            for label, pos, actual in (("first", pos1, move1), ("fourth", pos4, move4)):
                r = exact.get((u, pos))
                if not r:
                    continue
                pool, top = population.get(pos, rating, pace, side, 1 if label == "first" else 4)
                base = (pool[actual], int(top == actual))
                last = int(r.last[-1] == actual)
                previous = (.65 * last + .35 * pool[actual], last)
                posterior = add_prior(pool, top, r.counts, actual)
                adaptive = posterior if r.n > 1 else previous
                blended = {m: (pool[m] + (4*pool[m] + r.counts[m]) / (r.n+4)) / 2 for m in pool}
                half = (blended[actual], int(max(blended, key=blended.get) == actual))
                pmf = (base, previous, posterior, adaptive, half)
                scores.add([label], u, [p for p, _ in pmf], [v for _, v in pmf])
    return scores.results()


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--out", type=Path, default=Path("distant-results.json"))
    path = args.parse_args().out
    IDs = {}
    training, poses, origin = parse(IDs=IDs, windows=True)
    base = Population(training, poses)
    exact = defaultdict(Personal)
    for day in range(1, TRAIN + 1):
        for user, side, rating, pace, pos1, move1, pos4, move4, _ in training[day]:
            exact[user, pos1].remember(day, move1)
            exact[user, pos4].remember(day, move4)
    output = {"days_1_to_14": origin["eligible"], "horizons": {}}
    print("Frozen", origin["eligible"], flush=True)
    for month in HORIZONS:
        test, poses, stats = parse(month, IDs, poses, windows=True)
        sample = moves(test, base, exact)
        replay = defaultdict(list)
        for day in range(1, TRAIN+1):
            replay[day] = training[day]
        replay[15] = [event for d in range(1,32) for event in test[d]]
        metrics = evaluate_castling(replay, poses)
        castle = metrics["groups"]["new_with_history"]
        output["horizons"][month] = {
            "source_prefix_sha256": stats["source_sha256"],
            "records": stats["seen"], "eligible_games_with_returning_side": stats["eligible"],
            "moves": sample, "castling_novel": castle
        }
        print(month, stats["eligible"],
              {k: v["top1"] for k,v in sample["first"]["models"].items()},
              {k: v["top1"] for k,v in castle["models"].items()}, flush=True)
        path.write_text(json.dumps(output, indent=2) + "\n")


if __name__ == "__main__":
    main()
