"""Validate a complete sealed run and emit only aggregates. Python 3.11+, standard library."""
import argparse
import gzip
import json
import math
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
RULES = ("uniform", "share", "listed", "half", "matched", "flatListed", "flatHalf")
RANKS = {
    "listed": ("rated", 0),
    "half": ("rated", 0.5),
    "matched": ("rated", 484/889),
    "flatListed": ("flat", 0),
    "flatHalf": ("flat", 0.5),
}
ERRORS = {"Inaccuracy", "Mistake", "Blunder"}
SEVERE = {"Mistake", "Blunder"}
CODE = ["worker.mjs", "native.mjs", "queue.mjs", "PROTOCOL.md", "run.sh", "report.py",
        "sample.py", "frames.json", "clocks.json", "fetch.py"]


def digest(b):
    return sha256(b).hexdigest()


def exact_interval(cells):
    """Integer polynomial convolution of independent in-cell resamples."""
    poly = {0: 1}
    for values in cells.values():
        count = Counter(values)
        assert set(count).issubset({-1, 0, 1})
        if len(count) == 1:
            shift = len(values) * values[0]
            poly = {k+shift: v for k, v in poly.items()}
            continue
        factor = {0: 1}
        for _ in values:
            nxt = defaultdict(int)
            for delta, freq in count.items():
                for k, v in factor.items():
                    nxt[k+delta] += v*freq
            factor = nxt
        prod = defaultdict(int)
        for k, v in poly.items():
            for delta, freq in factor.items():
                prod[k+delta] += v*freq
        poly = prod
    total = sum(poly.values())
    def quantile(numerator):
        cumulative = 0
        for key in sorted(poly):
            cumulative += poly[key]
            if 40*cumulative >= numerator*total:
                return key
        raise ValueError("Bootstrap failure")
    return quantile(1), quantile(39)


def read_packets(paths, smoke):
    kind = "smoke" if smoke else "clocked"
    inp = (HERE / ("smoke.json" if smoke else "input.json")).read_bytes()
    payload = json.loads(inp)
    games = payload["games"]
    clocks = [None]*len(games) if smoke else json.loads((HERE/"clocks.json").read_text())
    assert len(games) == len(clocks) == (2 if smoke else 1280)
    pin = dict(input=digest(inp), code={name: digest((HERE/name).read_bytes()) for name in CODE},
               repo="992c0481cd344c590e56a1692b4985f7225dc946",
               maia="10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9",
               engine="38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6")
    stamp = digest(json.dumps(pin,separators=(",",":")).encode())
    records, parts, versions = {}, set(), set()
    for path in paths:
        packet = json.loads(gzip.decompress(path.read_bytes()))
        assert packet["kind"] == kind and packet["pin"] == pin and packet["stamp"] == stamp
        versions.add(packet["node"])
        part, total = packet["part"], packet["total"]
        assert total == len(paths) and 1 <= part <= total and part not in parts
        parts.add(part)
        for r in packet["records"]:
            i = r["index"]
            assert i not in records and i % total == part-1 and r["stamp"] == stamp
            records[i] = r
    assert set(records) == set(range(len(games)))
    rows = []
    for i, g in enumerate(games):
        r, times = records[i], clocks[i]
        offers, picks, labels = r["offers"], r["picks"], r["labels"]
        assert r["band"] == g["band"] and r["roots"] >= r["n"] >= 0
        assert len(offers) == min(4, r["n"]) and set(picks) == set(RULES)
        assert {str(p) for p in picks.values() if p is not None} == set(labels)
        assert all(o["ply"] in range(9+(g["side"]=="black"),161,2) for o in offers)
        assert picks["share"] == (offers[0]["ply"] if offers else None)
        for name, (mode, coeff) in RANKS.items():
            winner, high = picks["share"], 0.0
            for o in offers:
                f = o[mode]
                assert (f is not None) == (r["n"] > 1 and o["hasError"])
                if f is None:
                    continue
                assert f["listed"] >= 0 and f["missing"] >= -1e-10
                assert f["listed"]+f["missing"] <= 1+1e-10
                score = f["listed"] + coeff*f["missing"]
                if score > high:
                    winner, high = o["ply"], score
            assert picks[name] == winner
        row = dict(cell=(g.get("month"),g.get("pool"),g["band"]), roots=r["roots"], n=r["n"],
                   calls=sum(o["rated"] is not None for o in offers), judgments=len(labels))
        first = 9 + (g["side"]=="black")
        cap = min(160,len(g["moves"].split()))
        if not smoke:
            assert len(times) == len(range(first, cap+1, 2))
        for name in RULES:
            ply = picks[name]
            assert (ply is None) == (r["n"] == 0)
            label = labels.get(str(ply))
            if label is None:
                row[name] = dict(ply=None, time=None, error=0, severe=0, loss=0, seen=0)
                continue
            assert ply in range(first, cap+1, 2)
            assert label["grade"] in ERRORS | {"Best", "Good"} and math.isfinite(label["loss"])
            t = None if smoke else times[(ply-first)//2]
            row[name] = dict(ply=ply, time=t, error=int(label["grade"] in ERRORS),
                             severe=int(label["grade"] in SEVERE), loss=label["loss"], seen=int(label["seen"]))
        a, b = row["half"]["time"], row["listed"]["time"]
        row["clock"] = ("none" if not r["n"] else "unknown" if a is None or b is None else
                        "bothAbove30" if min(a,b)>30 else "bothLow" if max(a,b)<=30 else
                        "halfOnlyLow" if a<=30 else "listedOnlyLow")
        rows.append(row)
    return rows, payload, stamp, sorted(versions)


def summarize(rows, payload, stamp, versions, smoke):
    n = len(rows)
    def pp(count, denom=n):
        return round(100*count/denom, 6) if denom else None

    def pair(group, new="half", old="listed", metric="error", interval=False, gate=False):
        deltas = defaultdict(list)
        same = 0
        for row in group:
            one, two = row[new], row[old]
            diff = one[metric]-two[metric] if not gate or row["clock"]=="bothAbove30" else 0
            deltas[row["cell"]].append(diff)
            same += int(one["ply"] is not None and one["ply"]==two["ply"])
        signs = Counter(v for cell in deltas.values() for v in cell)
        size = len(group)
        diff = signs[1]-signs[-1]
        obj = dict(n=size, sameSelectedTurn=same, newOnly=signs[1], oldOnly=signs[-1],
                   net=diff, differencePp=pp(diff,size), contributionPp=pp(diff))
        if interval:
            lo, hi = exact_interval(deltas)
            obj.update(intervalCounts=[lo,hi], intervalPp=[pp(lo,size),pp(hi,size)])
        return obj

    primary = pair(rows,interval=True)
    severe = pair(rows,metric="severe",interval=True)
    report = dict(kind="SMOKE ONLY" if smoke else "clocked", stamp=stamp, node=versions, n=n,
                  covered=sum(r["n"]>0 for r in rows), roots=sum(r["roots"] for r in rows),
                  judgments=sum(r["judgments"] for r in rows), forecastsPerRatedRule=sum(r["calls"] for r in rows),
                  primary=primary, severe=severe, methods={}, controls={})
    if not smoke:
        pass_gate = (100*primary["net"] >= 3*n and primary["intervalCounts"][0]>0
                     and 100*severe["intervalCounts"][0] > -3*n)
        report["decision"] = "eligible_on_proxy" if pass_gate else "keep_listed"
    for rule in RULES:
        covered = [r[rule] for r in rows if r[rule]["ply"] is not None]
        report["methods"][rule] = dict(
            errors=sum(x["error"] for x in covered), severe=sum(x["severe"] for x in covered),
            errorPct=pp(sum(x["error"] for x in covered)), severePct=pp(sum(x["severe"] for x in covered)),
            meanLossIfSelected=round(sum(x["loss"] for x in covered)/len(covered),7) if covered else None,
            unlisted=sum(not x["seen"] for x in covered), lowTime=sum(x["time"] is not None and x["time"]<=30 for x in covered))
    for new, old in [("half","uniform"),("half","share"),("half","matched"),("matched","listed"),
                     ("flatHalf","flatListed"),("half","flatHalf"),("listed","flatListed")]:
        report["controls"][new+"-"+old] = pair(rows,new,old)
    report["flatSevere"] = pair(rows,"flatHalf","flatListed","severe")
    if not smoke:
        report["ampleClockContribution"] = pair(rows,interval=True,gate=True)
        report["time"] = {key: pair([r for r in rows if r["clock"]==key])
                          for key in ("bothAbove30","bothLow","halfOnlyLow","listedOnlyLow","unknown","none")}
        assert sum(v["net"] for v in report["time"].values()) == primary["net"]
        for ix, name in enumerate(("month","speed","band")):
            report[name] = {val: pair([r for r in rows if r["cell"][ix]==val])
                            for val in sorted({r["cell"][ix] for r in rows})}
        cells = Counter(r["cell"] for r in rows)
        assert len(cells) == 64 and set(cells.values()) == {20}
        frequencies = {k: payload["siteCounts"][k[0]][k[1]][k[2]] for k in cells}
        weighted = sum((r["half"]["error"]-r["listed"]["error"])*frequencies[r["cell"]] for r in rows)
        report["observedMixPp"] = pp(weighted, 20*sum(frequencies.values()))
    return report


if __name__=="__main__":
    if not __debug__:
        raise SystemExit("Please enable Python assertions.")
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smoke",action="store_true")
    parser.add_argument("packet",nargs="+",type=Path)
    args=parser.parse_args()
    print(json.dumps(summarize(*read_packets(args.packet,args.smoke),args.smoke),indent=2,sort_keys=True))
