"""Post hoc prequential mixture study. Read private features and emit only aggregates."""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
import json
import math
from pathlib import Path
import statistics

FLOOR = 1e-15
PAIRS = {"online": "maia_oe", "placebo_online": "placebo", "early_online": "early_oe"}
BASES = ("maia", "maia_oe", "placebo", "early_oe", "fixed")


def load(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def normalize(d):
    z = math.fsum(d.values())
    assert z > 0 and min(d.values()) >= 0
    return {m: v/z for m,v in d.items()}


def positive(d):
    assert abs(math.fsum(d.values())-1) < 1e-6 and min(d.values()) >= 0
    return normalize({m: max(FLOOR, v) for m,v in d.items()})


def adjusted(base, history):
    return normalize({m:p*(history["actual"].get(m,0)+1)/(history["maia"].get(m,0)+1)
                      for m,p in base.items()})


def blend(a, b, bits):
    """bits is the sum of observed log2(b/a) strictly before this decision."""
    assert a.keys() == b.keys()
    x = 2. ** (-abs(bits))
    wa, wb = (1., x) if bits <= 0 else (x, 1.)
    return {m: (wa*a[m] + wb*b[m])/(1+x) for m in a}


def sequential(rows, previous):
    # One state per model pair and account. June and November reset separately.
    states = dict.fromkeys(PAIRS, 0.)
    if previous is not None:
        states["carried_online"] = previous
    for base, personal, other, early, actual in rows:
        p = {"maia":base, "maia_oe":personal, "placebo":other, "early_oe":early,
             "fixed":blend(base, personal, 0.)}
        for method,state in states.items():
            p[method] = blend(base, p[PAIRS.get(method, "maia_oe")], state)
        yield p, actual
        for method in states:
            q = p[PAIRS.get(method, "maia_oe")]
            states[method] += math.log2(q[actual]/base[actual])


def prepare(own, other, late):
    for case in own["tests"]:
        if bool(case.get("late")) != late or not case["new"] or len(case["maia"]) < 2:
            continue
        raw = case["maia"]
        turn = str(case["turn"])
        a = positive(raw)
        b = positive(adjusted(raw, own["count"][turn]))
        c = positive(adjusted(raw, other["count"][turn]))
        yield a,b,c,(a if case["turn"] == 14 else b),case["actual"]


def paired(d, cluster):
    avg = statistics.mean(d.values())
    sums = Counter()
    for i,v in d.items():
        sums[cluster[i] if cluster else i] += v-avg
    k = len(sums)
    se = math.sqrt(k/(k-1)*sum(x*x for x in sums.values()))/len(d) if k>1 else None
    return {"mean":avg, "median":statistics.median(d.values()), "clusters":k,
            "ci95":None if k<2 else [avg-1.96*se, avg+1.96*se],
            "wins":sum(v>1e-12 for v in d.values()), "losses":sum(v< -1e-12 for v in d.values()),
            "ties":sum(abs(v)<=1e-12 for v in d.values())}


class Summary:
    def __init__(self):
        self.accounts = {}
        self.bins = defaultdict(Counter)
        self.n = Counter()

    def add(self, account, rows, previous=None):
        values = defaultdict(Counter)
        for choices,actual in sequential(rows, previous):
            self.n[account] += 1
            for name,p in choices.items():
                top = max(sorted(p),key=p.get)
                v = values[name]
                hit = int(top==actual)
                v["top1"] += hit
                v["bits"] -= math.log2(p[actual])
                v["brier"] += 1 - 2*p[actual] + math.fsum(x*x for x in p.values())
                self.bins[name][min(int(p[top]*10),9)] += p[top]-hit
        if not values:
            return 0.
        assert account not in self.accounts
        self.accounts[account] = values
        for mix,challenger in PAIRS.items():
            # The cumulative mixture probability is the mean of two sequence probabilities.
            a,b = values["maia"]["bits"],values[challenger]["bits"]
            truth = min(a,b)+1-math.log2(1+2**(-abs(a-b)))
            assert abs(truth-values[mix]["bits"]) < 1e-8
        return values["maia"]["bits"]-values["maia_oe"]["bits"]

    def report(self, cluster):
        if not self.accounts:
            return None
        n = sum(self.n.values())
        result = {"decisions":n, "accounts":len(self.accounts), "methods":{}}
        for name in next(iter(self.accounts.values())):
            x = {"ece10":sum(abs(v) for v in self.bins[name].values())/n,
                 "account_mean":{}, "decision_mean":{}}
            for metric in ("bits", "top1", "brier"):
                data = {i:row[name][metric] for i,row in self.accounts.items()}
                x["account_mean"][metric] = statistics.mean(v/self.n[i] for i,v in data.items())
                x["decision_mean"][metric] = sum(data.values())/n
            if name!="maia":
                refs = ["maia"]
                if name in PAIRS:
                    refs.append(PAIRS[name])
                if name=="carried_online":
                    refs.append("online")
                if name=="online":
                    refs.append("fixed")
                for ref in refs:
                    delta = {}
                    for metric,sign in (("bits",-1), ("top1",1), ("brier",-1)):
                        diff = {i:sign*(r[name][metric]-r[ref][metric])/self.n[i]
                                for i,r in self.accounts.items()}
                        delta[metric] = paired(diff, cluster if "placebo" in name else None)
                    x["gain_vs_"+ref] = delta
                extra = [r[name]["bits"]-r["maia"]["bits"] for r in self.accounts.values()]
                x["accounts_over_one_bit_worse_than_maia"] = sum(v > 1+1e-9 for v in extra)
                x["accounts_over_one_bit_better_than_maia"] = sum(v < -1-1e-9 for v in extra)
                if name in PAIRS:
                    assert x["accounts_over_one_bit_worse_than_maia"] == 0
            result["methods"][name] = x
        return result


def connected(mapping):
    groups = list(range(len(mapping)))
    def root(i):
        while i != groups[i]:
            i = groups[i]
        return i
    for i,j in enumerate(mapping):
        groups[root(i)] = root(j)
    return [root(i) for i in range(len(groups))]


def run(directory):
    sample = json.loads((directory/"sample.json").read_bytes())
    clock = json.loads((directory/"timing.json").read_bytes())
    stamp = clock["forecast"]["stamp"]
    assert stamp == clock["features"]["stamp"]
    src = directory/"private"/"inputs.json.gz"
    assert hashlib.sha256(src.read_bytes()).hexdigest() == sample["input_sha256"]
    matched = load(src)["placebo"]
    assert len(matched) == sample["accounts"]
    groups = connected(matched)
    june,late = Summary(),Summary()
    for i,j in enumerate(matched):
        own,other = [load(directory/"private"/"features"/(str(k)+".json.gz")) for k in (i,j)]
        assert own["stamp"] == other["stamp"] == stamp
        prior = june.add(i,prepare(own,other,False))
        if sample.get("sensitivity"):
            late.add(i,prepare(own,other,True),prior)
    return {"study":"posthoc-online-mixture-1", "synthetic":sample["synthetic"],
            "stamp":stamp, "sensitivity":sample.get("sensitivity"),
            "novel":june.report(groups), "late_novel":late.report(groups)}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    args=parser.parse_args()
    print(json.dumps(run(args.directory),sort_keys=True,separators=(",",":"),allow_nan=False))
