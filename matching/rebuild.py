"""Rebuild anonymous aggregates from the optional selection study intermediates."""
import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from random import Random
from statistics import mean, median

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "selection" / "rebuild"))
from cohort import band
from omissions import fit
from repeat import label_map
from selection import load_games, turns


def auc(scores, labels):
    pos = [s for s, y in zip(scores, labels) if y]
    neg = [s for s, y in zip(scores, labels) if not y]
    assert pos and neg
    return mean((s > t) + 0.5 * (s == t) for s in pos for t in neg)


def permutation(costs, groups, draws=200_000):
    """Independent shuffles without replacement. Whole fitted weights move as units."""
    seed = 217
    rng = Random(seed)
    ids = sorted(costs)
    assert sorted(i for group in groups for i in group) == ids
    n = len(ids)
    observed = sum(costs[i][i] for i in ids)
    expectation = sum(sum(costs[i][j] for j in g) / len(g) for g in groups for i in g) / n
    donors = [g.copy() for g in groups]
    count = 0
    total = 0
    for _ in range(draws):
        for donor in donors:
            rng.shuffle(donor)
        value = sum(
            costs[i][j] for g, donor in zip(groups, donors) for i, j in zip(g, donor)
        )
        count += value <= observed + 1e-12
        total += value
    return dict(
        seed=seed, draws=draws, atMostObserved=count,
        simulatedMean=total / draws / n, exactMean=expectation,
    )


def run(folder):
    games, priors = load_games(folder, True)
    blocks = turns(games, priors)
    training = fit(blocks)
    reference = label_map(folder / "independent-test.jsonl")
    dev, ids = list(range(16)), list(range(16, 48))
    groups = [[i for i in ids if games[12 * i]["band"] == k] for k in range(4)]
    assert all(len(g) == 8 for g in groups)
    history, test, slates = defaultdict(list), defaultdict(list), []
    no_overlap, complete = [], []
    for i in dev + ids:
        batch = games[12 * i:12 * (i + 1)]
        assert [g["game"] for g in batch] == list(range(12))
        b = band(median(g["rating"] for g in batch[:8]))
        assert all(g["player"] == i and g["band"] == b for g in batch)
        if i in ids and max(g["finish"] for g in batch[:8]) <= batch[8]["stamp"]:
            no_overlap.append(i)
            if all(any(x.allowed for x in seq) for seq in blocks[12*i:12*i + 8]):
                complete.append(i)
    for g, forecasts, block in zip(games, priors, blocks, strict=True):
        options = []
        for x in block:
            if x.game < 8 and x.own_new and x.v and not x.extra["covered"]:
                history[x.player].append(x.label[0])
            if not x.test:
                continue
            x.ref = reference[x.player, x.game, x.ply]
            test[x.player].append(x)
            if x.clean:
                k = forecasts["features"][str(x.ply)]["sound"]
                size = len(g["moves"][x.ply - 1]["candidates"])
                assert 1 <= k <= size
                if k == size:
                    assert x.v["listed"] == 0
                options.append((k / x.v["legal"], x.ply, k < size, x))
        if options:
            slates.append(sorted(options)[:4])
    assert sum(map(len, test.values())) == len(reference) == 3384
    assert len(slates) == 124
    assert sum(len(history[i]) for i in ids) == training["personalHistory"]
    base = training["errors"] / training["training"]
    own = {i: (sum(history[i]) + 12 * base) / (len(history[i]) + 12) for i in ids}
    by_band, dev_counts = {}, []
    for k, group in enumerate(groups):
        choice = [v for j in dev if games[12 * j]["band"] == k for v in history[j]]
        dev_counts.append([sum(choice), len(choice)])
        by_band.update({i: mean(choice) for i in group})
    weights = dict(
        own=own, half=dict.fromkeys(ids, .5), developmentBand=by_band,
        pooled=dict.fromkeys(ids, base), listed=dict.fromkeys(ids, 0.0),
    )
    for i in ids:
        for x in test[i]:
            assert x.v["personalBlend"] == x.v["listed"] + own[i] * x.v["missing"]

    def pick(slate, weight):
        # Keep the first choice for ties, including a slate with no forecast.
        best, high = slate[0][-1], 0.0
        if len(slate) > 1:
            for _, _, eligible, x in slate:
                if eligible:
                    score = x.v["listed"] + weight[x.player] * x.v["missing"]
                    if score > high:
                        best, high = x, score
        return best

    picks = {name: [pick(s, w) for s in slates] for name, w in weights.items()}
    different = [(x, y) for x, y in zip(picks["own"], picks["half"]) if x.ply != y.ply]
    out = dict(
        training=training, developmentByBand=dev_counts,
        players=len(ids), testTurns=len(reference), testGames=4 * len(ids),
        offered=len(slates), changed=len(different),
        affectedAccounts=len({x.player for x, y in different}),
        logicalCalls=sum(sum(o[2] for o in s) for s in slates if len(s) > 1),
        judges={},
    )
    for judge, field in [("SF17", "ref"), ("D10", "label")]:
        def error(x, position=0):
            return int(getattr(x, field)[position])

        def predictions(i, w):
            return [x.v["listed"] + w * x.v["missing"] for x in test[i]]

        target = {i: [error(x) for x in test[i]] for i in ids}

        def brier(i, w):
            return mean((s - y)**2 for s, y in zip(predictions(i, w), target[i]))

        # Compute the 32 by 32 matrix directly from the turns. Never publish it.
        costs = {i: {j: brier(i, own[j]) for j in ids} for i in ids}
        curves = {}
        for i in ids:
            curves[i] = [
                brier(i, 0),
                2 * mean((x.v["listed"] - error(x)) * x.v["missing"] for x in test[i]),
                mean(x.v["missing"]**2 for x in test[i]),
            ]
        moments = []
        for group in groups:
            moments.append(dict(
                n=len(group), coefficients=[mean(c) for c in zip(*(curves[i] for i in group))],
                weightMean=mean(own[i] for i in group),
                weightSecondMoment=mean(own[i]**2 for i in group),
                matched=mean(costs[i][i] for i in group),
            ))
        stats = {}
        for name, w in weights.items():
            stats[name] = dict(
                brier=mean(brier(i, w[i]) for i in ids),
                auc=mean(auc(predictions(i, w[i]), target[i]) for i in ids),
                errors=sum(error(x) for x in picks[name]),
                severe=sum(error(x, 1) for x in picks[name]),
            )
        contrasts = {}
        for measure in ["brier", "auc"]:
            def value(i, w):
                return brier(i, w) if measure == "brier" else auc(predictions(i, w), target[i])
            # Independently sorted contrasts only. No account index, band or fitted weight.
            contrasts[measure] = sorted(round(value(i, own[i]) - value(i, .5), 10) for i in ids)
        pair = {}
        for j, metric in enumerate(["errors", "severe"]):
            signs = Counter(error(x, j) - error(y, j) for x, y in different)
            pair[metric] = [signs[1], signs[0], signs[-1]]
        sensitivity = {}
        for name, group in [("noOverlap", no_overlap), ("fullHistory", complete)]:
            sensitivity[name] = dict(
                n=len(group), delta=mean(brier(i, own[i]) - brier(i, .5) for i in group)
            )
        out["judges"][judge] = dict(
            controls=stats, moments=moments, pair=pair, contrasts=contrasts,
            permutations=dict(all=permutation(costs, [ids]), within=permutation(costs, groups)),
            sensitivity=sensitivity,
        )
    return out


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Please enable Python assertions.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    print(json.dumps(run(args.folder), sort_keys=True, indent=2, allow_nan=False))
