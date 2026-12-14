"""Release aggregate metrics only. Individual workloads stay under private/."""
import argparse
from collections import Counter, defaultdict
import math
from pathlib import Path
import numpy as np
from sample import load, save
from trial import MODELS, RANK, POLICIES


def num(x):
    return round(float(x), 8)


def connected(matches):
    parent = list(range(len(matches)))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for i, j in enumerate(matches):
        a, b = find(i), find(j)
        parent[a] = b
    return [find(i) for i in range(len(matches))]


def paired(delta, ids, matched=None):
    # Per-account effects. Positive favors the named challenger.
    d = np.asarray(delta, dtype=float)
    assert len(ids) == len(d) and len(d)
    mu = np.mean(d)
    groups = Counter()
    for i, value in zip(ids, d):
        groups[matched[i] if matched else i] += value - mu
    g = len(groups)
    ci = None
    if g > 1:
        se = math.sqrt(g / (g-1) * sum(x*x for x in groups.values())) / len(d)
        ci = [num(mu - 1.96*se), num(mu + 1.96*se)]
    return {"mean": num(mu), "ci95": ci, "clusters": g, "median": num(np.median(d)),
            "wins": int((d > 1e-12).sum()), "losses": int((d < -1e-12).sum()),
            "ties": int((np.abs(d) <= 1e-12).sum())}


def prediction_report(out, n, stamp, groups):
    state = out / "private" / "forecast"
    values = defaultdict(dict)
    confidence = defaultdict(lambda: np.zeros((len(MODELS), 10, 3)))
    calls, heldout = 0, 0
    for i in range(n):
        file = load(state/f"{i}.json.gz")
        assert file["stamp"] == stamp
        calls += file["calls"]
        heldout += file["heldout"]
        for labels, row in file["rows"]:
            obs = np.asarray([row[m] for m in MODELS])
            bins = np.minimum((obs[:, 3] * 10).astype(int), 9)
            payload = np.column_stack([np.ones(len(MODELS)), obs[:, 0], obs[:, 3]])
            for label in labels:
                if i not in values[label]:
                    values[label][i] = np.zeros((len(MODELS), 5))
                values[label][i][:, :4] += obs
                values[label][i][:, 4] += 1
                confidence[label][np.arange(len(MODELS)), bins] += payload
    names = ("top1", "bits", "multiclass_brier", "top_confidence")
    effect_names = ("top1_gain", "bits_saved", "brier_saved")
    result = {}
    for label, data in sorted(values.items()):
        ids = list(data)
        sums = np.stack(list(data.values()))
        personal = sums[:, :, :4] / sums[:, :, 4:]
        total = sums.sum(0)
        pooled = total[:, :4] / total[:, 4:]
        methods = {}
        for j, name in enumerate(MODELS):
            weighted = {k: num(v) for k,v in zip(names, pooled[j])}
            equal = {k: num(v) for k,v in zip(names, personal[:, j].mean(0))}
            bs = confidence[label][j]
            weighted["ece10"] = num(np.abs(bs[:, 1] - bs[:, 2]).sum() / bs[:, 0].sum())
            report = {"decision_mean": weighted, "account_mean": equal}
            if label in ("novel", "repeat", "all"):
                report["bins_n_correct_sum_confidence"] = [[int(a), int(b), num(c)] for a,b,c in bs]
            for reference in (["maia", "placebo"] if name == "maia_oe" else ["maia"]):
                if name == reference:
                    continue
                diff = personal[:, j] - personal[:, MODELS.index(reference)]
                use = groups if {name,reference} & {"placebo","mix25","mix50"} else None
                report["vs_" + reference] = {
                    metric: paired(diff[:, k] * sign, ids, use)
                    for k, (metric, sign) in enumerate(zip(effect_names, (1, -1, -1)))
                }
            methods[name] = report
        result[label] = {"accounts": len(ids), "decisions": int(total[0,4]), "methods": methods}
    paired_users = {}
    for group in ("novel", "novel_turn4", "novel_turn8", "novel_turn14", "novel_start", "training_repeat"):
        first = values.get(group, {})
        later = values.get("late_"+group, {})
        common = sorted(first.keys() & later.keys())
        if not common:
            continue
        stats = {"accounts":len(common), "metrics":{}}
        for method in ("maia_oe", "early_oe", "placebo", "damped", "last"):
            target, base = MODELS.index(method), MODELS.index("maia")
            changes = []
            for src in (first, later):
                matrix = np.stack([src[i] for i in common])
                averages = matrix[:,:,:4] / matrix[:,:,4:]
                changes.append((averages[:,target] - averages[:,base]) * np.array([1,-1,-1,1]))
            by_metric = {}
            for k, metric in enumerate(("top1_gain","bits_saved","brier_saved")):
                z1,z2 = changes[0][:,k], changes[1][:,k]
                match = groups if method=="placebo" else None
                by_metric[metric] = {"june":paired(z1,common,match),
                                     "november":paired(z2,common,match),
                                     "change":paired(z2-z1,common,match)}
            stats["metrics"][method] = by_metric
        paired_users[group] = stats
    return {"calls": calls, "heldout_including_forced": heldout, "groups": result,
            "same_returners": paired_users}


def exercise_report(out, n, stamp):
    state = out / "private" / "exercises"
    totals, masses, results = Counter(), Counter(), {}
    for i in range(n):
        row = load(state / f"{i}.json.gz")
        assert row["stamp"] == stamp
        s = row["stats"]
        masses.update(s.pop("mass"))
        totals.update(s)
        if "lists" in row:
            results[i] = row["lists"]
    ids = list(results)
    output = {"sample_accounts": n, "with_three_games": len(ids), "totals": totals,
              "mean_menu_mass": {k: num(masses[k]/max(totals["roots"], 1)) for k in RANK}}
    if not results:
        return output
    methods = {}
    for name in POLICIES:
        data = [r[name] for r in results.values()]
        means = {k: num(np.mean([d[k] for d in data])) for k in data[0]}
        counts = {k: int(sum(d[k] for d in data)) for k in data[0]
                  if k not in {"mean_loss", "error_05", "error_10"}}
        gap = {}
        for v in ("mean_loss", "error_05", "error_10"):
            d = [s[name][v]-s["maia"][v] for s in results.values()]
            gap[v + "_gain"] = paired(d, ids)
        methods[name] = {"account_mean": means, "totals": counts, "vs_maia": gap}
    output["methods"] = methods
    return output


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    out = args.out
    sample = load(out/"sample.json")
    timing = load(out/"timing.json")
    data = load(out/"private"/"inputs.json.gz")
    n = sample["accounts"]
    groups = connected(data["placebo"])
    ratings = [np.mean([g[0] for g in row["train"]]) for row in data["profiles"]]
    gaps = [abs(ratings[i]-ratings[j]) for i,j in enumerate(data["placebo"])]
    stats = {"mean_rating_gap": num(np.mean(gaps)), "p95_rating_gap": num(np.quantile(gaps, .95)),
             "matched_groups": len(set(groups))}
    report = {"sample": sample, "parity": load(out/"parity.json"), "timing": timing, "placebo": stats}
    if "forecast" in timing:
        report["forecast"] = prediction_report(out, n, timing["forecast"]["stamp"], groups)
        primary = report["forecast"]["groups"]["novel"]
        challenger = primary["methods"]["maia_oe"]
        print("Novel", primary["accounts"], "accounts", primary["decisions"], "decisions", flush=True)
        print("Paired bits saved vs Maia", challenger["vs_maia"]["bits_saved"], flush=True)
        print("Paired bits saved vs placebo", challenger["vs_placebo"]["bits_saved"], flush=True)
        print("Top move, bits, multiclass Brier and calibration", flush=True)
        for name, method in primary["methods"].items():
            print(name, [method["account_mean"][k] for k in ("top1", "bits", "multiclass_brier")],
                  method["decision_mean"]["ece10"], flush=True)
        if "novel" in report["forecast"]["same_returners"]:
            common = report["forecast"]["same_returners"]["novel"]
            print("Same returners", common["accounts"],
                  common["metrics"]["maia_oe"]["bits_saved"], flush=True)
    if "exercises" in timing:
        report["exercises"] = exercise_report(out, n, timing["exercises"]["stamp"])
        rank = report["exercises"]
        print("Comparable shortlists", rank["with_three_games"], "of", n)
        if "methods" in rank:
            for name, row in rank["methods"].items():
                print(name, {k: row["account_mean"][k] for k in
                      ("mean_loss","error_05","error_10","top_changed","set_changed","slots_replaced")})
    print("Aggregate SHA256", save(out/"aggregate.json.gz", report), flush=True)


if __name__ == "__main__":
    main()
