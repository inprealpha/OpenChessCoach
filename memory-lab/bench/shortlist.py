"""Post hoc robustness of paired exercise results from aggregate counts alone.

No individual records are recovered. The resulting histogram is over net changes
among the three shortlisted slots per account.
"""
import argparse
import gzip
import json
import math
from pathlib import Path


def histogram(row,n):
    w,l,t=[row[k] for k in ("wins","losses","ties")]
    assert w+l+t==n
    # Stored means and interval endpoints were rounded to eight decimals.
    sums=[3*n*(row["mean"]+err) for err in (-5.01e-9,5.01e-9)]
    assert math.ceil(sums[0])==math.floor(sums[1])
    s=math.ceil(sums[0])
    h=(row["ci95"][1]-row["ci95"][0])/2
    squares=[9*n*(n-1)*((h+err)/1.96)**2+s*s/n for err in (-5.01e-9,5.01e-9)]
    assert math.ceil(squares[0])==math.floor(squares[1])
    q=math.ceil(squares[0])
    # Extra squared units over the nonzero count are 3 per double and 8 per triple.
    solutions=[]
    for triples in range((q-w-l)//8+1):
        rest=q-w-l-8*triples
        if rest%3:
            continue
        doubles=rest//3
        for wins3 in range(triples+1):
            losses3=triples-wins3
            for wins2 in range(doubles+1):
                losses2=doubles-wins2
                counts=[losses3,losses2,l-losses2-losses3,t,w-wins2-wins3,wins2,wins3]
                if min(counts)<0:
                    continue
                if sum(j*k for j,k in zip(range(-3,4),counts))==s:
                    solutions.append(counts)
    assert len(solutions)==1,"The rounded summary does not uniquely determine an aggregate histogram"
    return solutions[0]


def robustness(report,method,metric):
    import numpy as np
    n=report["with_three_games"]
    row=report["methods"][method]["vs_maia"][metric+"_gain"]
    counts=histogram(row,n)
    mass=np.asarray(counts,dtype=float)/n
    support=np.array([1.])
    for _ in range(n):
        support=np.convolve(support,mass)
    assert abs(support.sum()-1)<1e-10
    axis=np.arange(-3*n,3*n+1)
    assert abs(float(axis@support)/(3*n)-row["mean"])<1e-8
    positions=np.searchsorted(support.cumsum(),[.025,.975])
    p25,p975=axis[positions].tolist()
    positive,negative=row["wins"],row["losses"]
    k=positive+negative
    tail=sum(math.comb(k,i) for i in range(min(positive,negative)+1))
    return {"counts_by_net_change_minus3_to_plus3":counts,
            "bootstrap95_total_flags":[p25,p975],
            "bootstrap95_fraction":[round(p25/(3*n),8),round(p975/(3*n),8)],
            "two_sided_sign_probability":round(min(1,2*tail/(2**k)),8)}


def run(file):
    r=json.loads(gzip.decompress(file.read_bytes()))["exercises"]
    return {m:{k:robustness(r,m,k) for k in ("error_05","error_10")}
            for m in ("maia_oe","early_oe","damped","pool_exposure") if m in r["methods"]}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("original",type=Path)
    parser.add_argument("adjusted",type=Path)
    args=parser.parse_args()
    print(json.dumps({"posthoc":True,"frozen":run(args.original),"adjusted":run(args.adjusted)},indent=2))
