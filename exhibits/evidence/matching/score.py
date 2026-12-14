"""Check paired intervals and shuffle expectations. No external dependencies."""
import json
from pathlib import Path
from random import Random
from statistics import mean

HERE = Path(__file__).resolve().parent
LABELS = {"SF17": "Native Stockfish 17.1", "D10": "Stockfish 18 Lite at depth 10"}
NAMES = {
    "listed": "Listed errors only",
    "pooled": "Overall development weight",
    "developmentBand": "Development weight by rating band",
    "half": "Fixed half",
    "own": "Own history",
}


def loss(curve, value, second=None):
    a, b, c = curve
    return a + b * value + c * (value**2 if second is None else second)


def interval(diffs):
    """Paired player bootstrap. The stored anonymous differences are sorted."""
    rng = Random(217)
    n = len(diffs)
    boot = sorted(sum(rng.choices(diffs, k=n)) / n for _ in range(20_000))
    return boot[499], boot[19_499]


def check_and_score(data):
    assert (data["players"], data["testTurns"], data["testGames"]) == (32, 3384, 128)
    assert 0 < data["affectedAccounts"] <= data["changed"] <= data["offered"] <= data["testGames"]
    assert 0 <= data["logicalCalls"] <= 4 * data["offered"]
    train = data["training"]
    counts = data["developmentByBand"]
    assert train == dict(errors=484, training=889, personalHistory=1805)
    assert len(counts) == 4 and list(map(sum, zip(*counts))) == [484, 889]
    dev_band = [e / n for e, n in counts]
    scored = {}
    for judge in LABELS:
        z = data["judges"][judge]
        bands, methods = z["moments"], z["controls"]
        assert len(bands) == 4 and all(row["n"] == 8 for row in bands)
        for row in bands:
            assert 0 <= row["weightMean"]**2 <= row["weightSecondMoment"] <= row["weightMean"] <= 1
            assert 0 < row["coefficients"][2] <= 1
        curves = [g["coefficients"] for g in bands]
        global_curve = [mean(v) for v in zip(*curves)]
        constant = {"listed": 0, "pooled": 484/889, "half": .5}
        for key, w in constant.items():
            assert abs(loss(global_curve, w) - methods[key]["brier"]) < 1e-12
        benchmark = mean(loss(c, w) for c, w in zip(curves, dev_band))
        assert abs(benchmark - methods["developmentBand"]["brier"]) < 1e-12
        own = mean(g["matched"] for g in bands)
        assert abs(own - methods["own"]["brier"]) < 1e-12
        for controls in methods.values():
            assert 0 <= controls["severe"] <= controls["errors"] <= data["offered"]
            assert 0 <= controls["auc"] <= 1 and 0 <= controls["brier"] <= 1
        for key, (plus, tie, minus) in z["pair"].items():
            assert 0 <= min(plus, tie, minus) and plus + tie + minus == data["changed"]
            assert plus - minus == methods["own"][key] - methods["half"][key]
        ci = {}
        for key in ("brier", "auc"):
            deltas = z["contrasts"][key]
            assert len(deltas) == 32 and sorted(deltas) == deltas
            diff = methods["own"][key] - methods["half"][key]
            assert abs(diff - mean(deltas)) <= 5.01e-11
            low, high = interval(deltas)
            ci[key] = [diff, low, high]
        shuffles = {}
        for mode in ["all", "within"]:
            if mode == "all":
                groups = [(global_curve, mean(g["weightMean"] for g in bands),
                           mean(g["weightSecondMoment"] for g in bands))]
            else:
                groups = [(g["coefficients"], g["weightMean"], g["weightSecondMoment"]) for g in bands]
            common = mean(loss(c, mu) for c, mu, _ in groups)
            shuffled = mean(loss(c, mu, sec) for c, mu, sec in groups)
            dispersion = mean(c[2] * (sec - mu**2) for c, mu, sec in groups)
            test = z["permutations"][mode]
            assert abs(common + dispersion - shuffled) < 1e-12
            assert abs(shuffled - test["exactMean"]) < 1e-12
            assert abs(shuffled - test["simulatedMean"]) < 0.00003
            assert (test["seed"], test["draws"]) == (217, 200_000)
            assert 0 <= test["atMostObserved"] <= test["draws"]
            freq = (test["atMostObserved"] + 1) / (test["draws"] + 1)
            shuffles[mode] = [shuffled, common, dispersion, shuffled - own, freq]
        scored[judge] = (ci, shuffles)
    return scored



if __name__ == "__main__":
    data = json.loads((HERE / "evidence.json").read_text())
    for judge, (ci, shuffles) in check_and_score(data).items():
        print(LABELS[judge], "own minus fixed half, paired 95% interval", *ci["brier"])
        print("Within rating band, shuffled loss, loss at mean, dispersion penalty, gap, tail")
        print(*(round(x, 6) for x in shuffles["within"]))
