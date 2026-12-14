"""Recompute the decision and three bootstrap intervals directly from aggregate counts."""
import csv
import json
from collections import defaultdict
from itertools import product
from math import comb
from pathlib import Path

HERE = Path(__file__).resolve().parent


def interval(rows, prefix):
    # Compute the entire distribution by counting multinomial resamples in each cell.
    totals = {0: 1}
    denominator = 1
    for row in rows:
        n = row["n"]
        up, down = row[prefix+"HalfOnly"], row[prefix+"ListedOnly"]
        neutral = n - up - down
        assert min(up, down, neutral) >= 0
        cell = defaultdict(int)
        for i in range(n+1):
            for j in range(n-i+1):
                count = comb(n,i) * comb(n-i,j) * up**i * down**j * neutral**(n-i-j)
                if count:
                    cell[i-j] += count
        assert sum(cell.values()) == n**n
        denominator *= n**n
        joint = defaultdict(int)
        for a, na in totals.items():
            for b, nb in cell.items():
                joint[a+b] += na*nb
        totals = joint
    assert sum(totals.values()) == denominator
    lo, hi, mass = None, None, 0
    for count, ways in sorted(totals.items()):
        mass += ways
        if lo is None and 40*mass >= denominator:
            lo = count
        if 40*mass >= 39*denominator:
            hi = count
            break
    return [lo,hi]


def check():
    report = json.loads((HERE / "evidence.json").read_text())
    with (HERE / "cells.csv").open(newline="") as f:
        cells = [{k: v if k in ("month","speed","band") else int(v)
                  for k,v in row.items()} for row in csv.DictReader(f)]
    assert len(cells) == 64 and all(r["n"] == 20 for r in cells)
    assert {(r["month"],r["speed"],r["band"]) for r in cells} == set(
        product(report["month"], ("blitz","rapid"), ("0","1","2","3")))
    def total(key, rows=cells):
        return sum(r[key] for r in rows)
    n = total("n")
    assert n == 1280 and total("eligibleSides") == 2*70055
    assert total("forecasts") == report["forecastsPerRatedRule"]
    for key in ("n","covered","roots","judgments"):
        assert total(key) == report[key]
    for r in cells:
        assert 0 <= r["same"] <= r["covered"] <= r["n"]
        assert 0 <= r["ample"] <= r["covered"]
        assert 0 <= r["forecasts"] <= 4*r["covered"]
        for rule in ("Half","Listed"):
            assert 0 <= r["severe"+rule] <= r["error"+rule] <= r["covered"]
            assert 0 <= r["ample"+rule] <= min(r["error"+rule],r["ample"])
        for key in ("error","severe","ample"):
            a,b = r[key+"Half"],r[key+"Listed"]
            plus,minus = r[key+"HalfOnly"],r[key+"ListedOnly"]
            assert a-b == plus-minus and a>=plus and b>=minus
            assert plus+minus <= r["covered"]-r["same"]
            assert a+minus <= (r["ample"] if key=="ample" else r["covered"])
    for key in ("month","speed","band"):
        for name, ref in report[key].items():
            rows = [r for r in cells if r[key] == name]
            assert total("n",rows) == ref["n"]
            assert total("same",rows) == ref["sameSelectedTurn"]
            assert total("errorHalfOnly",rows) == ref["newOnly"]
            assert total("errorListedOnly",rows) == ref["oldOnly"]
            assert round(100*(ref["newOnly"]-ref["oldOnly"])/ref["n"],6) == ref["differencePp"]
    weights = sum((r["errorHalf"]-r["errorListed"])*r["eligibleSides"] for r in cells)
    assert round(100*weights/(20*total("eligibleSides")),6) == report["observedMixPp"]
    endpoints = {}
    for key, name in (("error","primary"),("severe","severe"),("ample","ampleClockContribution")):
        ref = report[name]
        net = total(key+"HalfOnly")-total(key+"ListedOnly")
        assert ref["net"] == net and ref["n"] == n
        assert ref["newOnly"] == total(key+"HalfOnly")
        assert ref["oldOnly"] == total(key+"ListedOnly")
        assert ref["sameSelectedTurn"] == total("same")
        assert ref["differencePp"] == round(100*net/n,6)
        if key == "ample":
            assert report["time"]["bothAbove30"]["n"] == total("ample")
            assert report["time"]["bothAbove30"]["net"] == net
        else:
            field = "errors" if key=="error" else "severe"
            for rule in ("half","listed"):
                assert total(key+rule.capitalize()) == report["methods"][rule][field]
        bounds = interval(cells,key)
        assert bounds == ref["intervalCounts"]
        assert [round(100*x/n,6) for x in bounds] == ref["intervalPp"]
        endpoints[key] = bounds
        print(f"{name}  net {net:+d}   {100*net/n:+.3f} pp    95% interval {bounds} in counts")
    threshold = 100*(total("errorHalf")-total("errorListed")) >= 3*n
    passed = threshold and endpoints["error"][0]>0 and 100*endpoints["severe"][0]>-3*n
    expected = "eligible_on_proxy" if passed else "keep_listed"
    assert report["decision"] == expected
    print(f"Verified {len(cells)} cells, {n} assignments and decision {expected}.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable Python assertions.")
    check()
