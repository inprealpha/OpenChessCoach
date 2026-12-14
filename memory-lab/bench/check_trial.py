"""Internal consistency checks for the aggregate, with optional synthetic mode."""
import argparse
from collections import Counter
import gzip
import hashlib
import json
import math
from pathlib import Path

M = ("pool", "maia", "pool_oe", "counts", "pool_exposure", "maia_oe", "damped", "placebo", "last")
POLICIES = ("maia", "counts", "pool_exposure", "maia_oe", "damped", "uniform")
FINGERPRINT = "10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9"


def close(a, b):
    assert math.isclose(a, b, abs_tol=0.0000001), (a,b)


def paired(x, n, effect):
    assert x["wins"] + x["losses"] + x["ties"] == n
    close(x["mean"], effect)
    if x["ci95"]:
        close(sum(x["ci95"])/2, x["mean"])


def check_posthoc(r, filename, exact):
    body = json.loads(Path(filename).read_text())
    assert body["synthetic"] == r["sample"]["synthetic"]
    assert body["sensitivity"] == r["sample"].get("sensitivity")
    assert body["stamp"] == r["timing"]["forecast"]["stamp"]
    forecast = r["forecast"]["groups"]
    if exact:
        assert body["study"] == "posthoc-exact-replay-1"
        groups = body["groups"]
        assert all("_turn" not in k for k in groups)
        for base in ("repeat","late_repeat"):
            if base not in groups:
                continue
            n=groups[base]["decisions"]
            assert n == sum(body["turn_decisions"].get(base+"_turn"+str(t),0) for t in (4,8,14))
            assert n == sum(groups.get(base+s,{}).get("decisions",0)
                            for s in ("_one","_two_to_four","_five_plus"))
            if base+"_one" in groups:
                m = groups[base+"_one"]["methods"]
                close(m["last"]["account_mean"]["top1"],m["same_1"]["account_mean"]["top1"])
                assert m["last"]["account_mean"] == m["last_or_four"]["account_mean"]
    else:
        assert body["study"] == "posthoc-online-mixture-1"
        groups = {k:body[k] for k in ("novel","late_novel") if body[k]}
    for k,g in groups.items():
        reference = k if not exact else k.replace("repeat","training_repeat")
        source = forecast.get(reference)
        if k in ("novel","late_novel","repeat","late_repeat"):
            assert source and source["accounts"]==g["accounts"] and source["decisions"]==g["decisions"]
        for name,m in g["methods"].items():
            if source and name in source["methods"]:
                old = source["methods"][name]
                close(m["ece10"],old["decision_mean"]["ece10"])
                for section in ("account_mean","decision_mean"):
                    for metric in ("top1","bits","brier"):
                        old_metric = "multiclass_brier" if metric=="brier" else metric
                        close(m[section][metric],old[section][old_metric])
            for key,v in m.items():
                if key.startswith("gain_vs_"):
                    ref = g["methods"][key[len("gain_vs_"):]]["account_mean"]
                    for metric,sign in (("bits",-1),("brier",-1),("top1",1)):
                        paired(v[metric],g["accounts"],sign*(m["account_mean"][metric]-ref[metric]))
            if name in ("online","early_online","placebo_online"):
                assert m["accounts_over_one_bit_worse_than_maia"] == 0
                raw = g["methods"][{"online":"maia_oe","early_online":"early_oe",
                                    "placebo_online":"placebo"}[name]]
                for key in ("wins","losses","ties"):
                    assert m["gain_vs_maia"]["bits"][key] == raw["gain_vs_maia"]["bits"][key]
    print("Verified",body["study"])


def verify(filename, synthetic=False, blend=None, exact=None):
    raw = Path(filename).read_bytes()
    r = json.loads(gzip.decompress(raw))
    sample = r["sample"]
    number = sample["accounts"]
    sensitivity = sample.get("sensitivity") == "posthoc-suffix-v1"
    names = M + (("early_oe","mix25","mix50","recent1","recent3","recent6","recent12") if sensitivity else ())
    ranking_names = POLICIES + (("early_oe",) if sensitivity else ())
    n_late = sample["late_games"] if sensitivity else 0
    assert bool(sample["synthetic"]) == synthetic
    assert 0 < number <= 1200
    assert r["parity"]["n"] == 48 and r["parity"]["largest_abs_difference"] < 1e-4
    assert r["parity"]["model_sha256"] == FINGERPRINT
    assert r["parity"]["commit"] == "992c0481cd344c590e56a1692b4985f7225dc946"
    assert r["parity"]["engine_sha256"] == "38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6"
    assert len({s["stamp"] for s in r["timing"].values()}) == 1
    if not synthetic:
        assert 12*number <= sample["training_games"] <= 24*number
        assert sample["test_games"] == 8*number
        months = {"2015-04":2,"2015-05":18,"2015-06":14}
        if sensitivity:
            months["2015-11"]=14
            assert 4*sample["late_accounts"] <= n_late <= 8*sample["late_accounts"]
        assert Counter(f["month"] for f in sample["frames"]) == months
        offset = Counter()
        for f in sample["frames"]:
            assert f["start"] == offset[f["month"]]
            assert len(f["sha256"]) == 64
            offset[f["month"]] += f["length"]
    assert r["forecast"]["calls"] == 3*(sample["training_games"]+sample["test_games"]+n_late)
    assert r["forecast"]["heldout_including_forced"] == 3*(sample["test_games"]+n_late)
    groups = r["forecast"]["groups"]
    assert groups["all"]["decisions"] == sum(groups[name]["decisions"] for name in ("novel","repeat") if name in groups)
    for label in ("novel", "repeat"):
        if label in groups:
            for suffix, bins in (("turn", (4,8,14)), ("rating", (0,1,2)), ("speed", (0,1))):
                assert groups[label]["decisions"] == sum(groups.get(f"{label}_{suffix}{t}",{}).get("decisions",0)
                                                        for t in bins)
    if sensitivity:
        assert groups["late_all"]["decisions"] == sum(groups[k]["decisions"] for k in ("late_novel","late_repeat") if k in groups)
        for label,g in r["forecast"]["same_returners"].items():
            assert g["accounts"] <= min(groups[label]["accounts"], groups["late_"+label]["accounts"])
            for view in g["metrics"].values():
                for row in view.values():
                    paired(row["change"],g["accounts"],row["november"]["mean"]-row["june"]["mean"])
        for turn in ("4","8","14"):
            by_turn = groups["novel_turn"+turn]["methods"]
            reference = "maia" if turn=="14" else "maia_oe"
            assert by_turn["early_oe"]["account_mean"] == by_turn[reference]["account_mean"]
    for name, result in groups.items():
        n = result["accounts"]
        count = result["decisions"]
        assert n <= number and n <= count
        methods = result["methods"]
        assert set(methods) == set(names)
        for model, view in methods.items():
            for section in ("account_mean","decision_mean"):
                x = view[section]
                assert 0 <= x["top1"] <= 1 and 0 <= x["top_confidence"] <= 1
                assert 0 <= x["multiclass_brier"] <= 2 and 0 <= x["bits"] <= 50
            for ref in ("maia","placebo"):
                if "vs_"+ref not in view:
                    continue
                v = view["vs_"+ref]
                x, y = view["account_mean"], methods[ref]["account_mean"]
                paired(v["top1_gain"], n, x["top1"]-y["top1"])
                paired(v["bits_saved"], n, y["bits"]-x["bits"])
                paired(v["brier_saved"], n, y["multiclass_brier"]-x["multiclass_brier"])
            if "bins_n_correct_sum_confidence" in view:
                bins = view["bins_n_correct_sum_confidence"]
                assert len(bins) == 10
                assert sum(b[0] for b in bins) == count
                close(sum(b[1] for b in bins)/count, view["decision_mean"]["top1"])
                close(sum(b[2] for b in bins)/count, view["decision_mean"]["top_confidence"])
                close(sum(abs(b[1]-b[2]) for b in bins)/count, view["decision_mean"]["ece10"])
    if "exercises" in r:
        q = r["exercises"]
        n = q["with_three_games"]
        assert q["sample_accounts"] == number
        assert q["totals"]["roots"] == groups["novel"]["decisions"]
        assert all(0 <= v <= 1 for v in q["mean_menu_mass"].values())
        assert q["totals"]["positive_roots"] >= 3*n
        if n:
            assert 3*n <= q["totals"]["judged"] <= 3*len(ranking_names)*n
            assert set(q["methods"]) == set(ranking_names)
            base = q["methods"]["maia"]["account_mean"]
            for k, method in q["methods"].items():
                x = method["account_mean"]
                assert 0 <= x["error_10"] <= x["error_05"] <= 1
                assert 0 <= x["games_changed"] <= x["slots_replaced"] <= 3
                assert 0 <= x["set_changed"] <= x["slots_replaced"]
                close(sum(x[f"turn{t}"] for t in (4,8,14)),3)
                close(sum(v for label,v in x.items() if label.startswith("top") and "_to" in label),1)
                for key in ("mean_loss","error_05","error_10"):
                    paired(method["vs_maia"][key+"_gain"], n, x[key]-base[key])
    print("Verified",number,"accounts,",groups["novel"]["decisions"],"new decisions,",
          "exercise stage" if "exercises" in r else "forecast only", hashlib.sha256(raw).hexdigest())
    if blend:
        check_posthoc(r,blend,False)
    if exact:
        check_posthoc(r,exact,True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("aggregate", type=Path)
    p.add_argument("--synthetic", action="store_true")
    p.add_argument("--blend",type=Path)
    p.add_argument("--exact",type=Path)
    opts = p.parse_args()
    verify(opts.aggregate,opts.synthetic,opts.blend,opts.exact)
