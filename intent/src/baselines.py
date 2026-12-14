"""Additional engine budgets and paired latency measurements."""
from __future__ import annotations

import argparse, json, time
from collections import defaultdict
from statistics import mean, median
from pathlib import Path

from bench import REF, SKIM, audit_cases
from plan import Engine, Goal, digest, price, replay, shortlist, solve
from report import all_items, paired_ci, subset, subsets, table


METHODS=("Skim-both4","PV4","PV4-long","PV6","PV8")


def test(c,ref,timed,e):
    b=replay(c["history"])
    b.push_uci(c["played"])
    goal=Goal(**c["goal"])
    n=SKIM*sum(int(bool(row)) for pair in ref["skim"].values() for row in pair)
    out={"key":c["key"],"timed":timed}
    for method in sorted(METHODS,key=lambda s:digest("latency-order",c["key"],s)):
        if not timed and method in ("Skim-both4","PV4"):continue
        start=time.perf_counter()
        old_nodes,old_calls=e.nodes,e.calls
        if method=="Skim-both4":
            skim=solve(b,goal,e,SKIM)
            ids=shortlist(skim,4)
        else:
            count=int(method[2])
            budget=n*3 if method=="PV4-long" else n
            info=e.search(b,budget,k=count)
            ids=[entry[1] for entry in info]
        if timed:
            chosen=solve(b,goal,e,REF,[b.parse_uci(q) for q in ids])
        elapsed=time.perf_counter()-start
        if timed:
            assert chosen==subset(ref['full'],ids)
            if method in ("Skim-both4","PV4"):assert ids==subsets(ref)[method][0]
        out[method]=[ids,e.nodes-old_nodes,e.calls-old_calls,round(elapsed,5)]
    return out


def summarize(deep,results):
    data=defaultdict(list)
    for c,rec,audit in deep:
        row=results[c["key"]]
        t,q,cost,v=price(audit["full"])
        for method in METHODS:
            if method in row:
                ids,n,calls,wall=row[method]
                if not row["timed"]:
                    n+=REF*sum(int(bool(s)) for pair in subset(rec['full'],ids).values() for s in pair)
            else:
                ids,selector=subsets(rec)[method]
                n=rec['costs'][selector][0]+REF*sum(int(bool(s)) for pair in subset(rec['full'],ids).values() for s in pair)
                wall=None
            est,w,_,_=price(subset(rec["full"],ids))
            tr=price({w:audit["full"][w]},anchor=v)[0]
            could=price(subset(audit["full"],ids),anchor=v)[0]
            data[method].append(dict(positive=t>=50,flag=est>=50,verified=tr>=50 and est>=50,
                could=could>=50,n=n,wall=wall if row["timed"] else None))
    for method,vals in data.items():
        times=sorted(x["wall"] for x in vals if x["wall"] is not None)
        print(method,{k:sum(x[k] for x in vals) for k in ('positive','flag','verified','could')},
              "mean nodes",round(mean(x['n'] for x in vals)), "median, p95 seconds",round(median(times),3),
              round(times[int(.95*len(times))],3))
        if method!="Skim-both4":
            primary=data["Skim-both4"]
            print("  conditional hit difference in favor of goal search",paired_ci(
                [x["verified"] for x in primary if x["positive"]],[x["verified"] for x in vals if x["positive"]]),
                "median paired time ratio",round(median(s["wall"]/x["wall"]
                    for s,x in zip(primary,vals) if s["wall"] is not None),3))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    args=p.parse_args()
    items,deep=all_items()
    timed={x["key"] for x in audit_cases([c for c,r in items])}
    dest=Path("baselines.jsonl")
    if args.run:
        e=Engine()
        try:
            done=set(table(dest)) if dest.exists() else set()
            with dest.open("a") as f:
                for c,r in items:
                    if c["key"] in done:continue
                    out=test(c,r,c['key'] in timed,e)
                    print(json.dumps(out,separators=(",",":")),file=f,flush=True)
        finally:e.close()
    summarize(deep,table(dest))


if __name__=="__main__":main()
