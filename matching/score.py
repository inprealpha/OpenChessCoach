"""Check the aggregate evidence and regenerate TABLES.md. No external dependencies."""
import argparse
import json
from hashlib import sha256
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


def render(data):
    result = check_and_score(data)
    out = []
    def text(s):
        out.extend([s, ""])

    def table(header, rows):
        def row(fields):
            out.append("| " + " | ".join(fields) + " |")
        row(header)
        row(["---"] + ["---:"] * (len(header) - 1))
        for fields in rows:
            row(fields)
        out.append("")

    text("# Matching histories to players · numerical appendix")
    text("Generated from [anonymous evidence](evidence.json) by [score.py](score.py). "
         "See the [study](README.md) for the questions, exclusions and interpretation.")
    text(f"The first two metrics use {data['testTurns']:,} decisions from {data['players']} accounts "
         "with equal weight per account. Lower Brier loss and higher AUC are better. "
         f"The final two columns count recorded errors on the {data['offered']} offers in "
         f"{data['testGames']} test games. Each rule would request {data['logicalCalls']} forecasts.")
    for judge, title in LABELS.items():
        text(f"## {title}")
        z = data["judges"][judge]
        ci, shuffles = result[judge]
        table(["Rule", "Brier loss", "AUC", "Errors", "Severe"], [
            [title, f"{row['brier']:.6f}", f"{row['auc']:.6f}", str(row['errors']), str(row['severe'])]
            for name, title in NAMES.items() for row in [z["controls"][name]]
        ])
        table(["Own minus half", "Difference", "Paired 95% interval"], [
            [label, f"{diff:+.6f}", f"[{lo:+.6f}, {hi:+.6f}]"]
            for key, label in [("brier", "Brier loss"), ("auc", "AUC")]
            for diff, lo, hi in [ci[key]]
        ])
        text(f"Only {data['changed']} offers changed across {data['affectedAccounts']} accounts. "
             "The next table counts just these changes. A tie means both choices had the same binary outcome.")
        table(["Outcome", "Only own", "Tied", "Only half"], [
            [label, *map(str, z["pair"][key])] for key, label in [("errors", "Error"), ("severe", "Severe")]
        ])
        text("The expected loss after a shuffle equals the loss at the group mean weight plus "
             "the dispersion penalty. The last column is the smoothed fraction of 200,000 "
             "random assignments at least as accurate as the original matching.")
        table(["Shuffle", "Expected loss", "At mean weight", "Penalty", "Expected minus own", "Lower tail"], [
            [label, f"{a:.6f}", f"{b:.6f}", f"{c:.6f}", f"{d:+.6f}", f"{f:.3%}"]
            for key, label in [("all", "All players"), ("within", "Within rating band")]
            for a, b, c, d, f in [shuffles[key]]
        ])
        table(["History check", "Accounts", "Brier loss, own minus half"], [
            [label, str(r["n"]), f"{r['delta']:+.6f}"]
            for key, label in [("noOverlap", "No timing overlap"), ("fullHistory", "Also eight reviewable games")]
            for r in [z["sensitivity"][key]]
        ])
    return "\n".join(out)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Please enable Python assertions.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify the bundled ledger, appendix and digests")
    parser.add_argument("--evidence", type=Path, default=HERE / "evidence.json")
    args = parser.parse_args()
    appendix = render(json.loads(args.evidence.read_text()))
    if args.check:
        assert appendix == (HERE / "TABLES.md").read_text()
        for line in (HERE / "SHA256SUMS").read_text().splitlines():
            digest, name = line.split()
            assert sha256((HERE / name).read_bytes()).hexdigest() == digest
        print("Matching study verified. The paired intervals and both shuffle expectations agree.")
    else:
        print(appendix, end="")
