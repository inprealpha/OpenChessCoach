"""Independent ordinary evaluations and deeper traces for selected questions.

Exploratory checks. They do not alter the predeclared benchmark or inclusion.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path


from bench import AUDIT, read
from plan import Engine, Goal, price, replay, solve
from report import table


def direct(c,e):
    b=replay(c['history'])
    return {"key":c["key"],
            "free":e.search(b,AUDIT,pvlen=7)[0],
            "now":e.search(b,AUDIT,moves=[b.parse_uci(c["now"])],pvlen=7)[0],
            "delay":e.search(b,AUDIT,moves=[b.parse_uci(c["played"])],pvlen=7)[0]}


def traces(c,e,audit):
    b=replay(c['history'])
    b.push_uci(c['played'])
    g=Goal(**c["goal"])
    full=audit["full"]
    t,q,cost,v=price(full)
    row=solve(b,g,e,AUDIT,replies=[b.parse_uci(q)],pvlen=9)[q]
    for orig,rerun in zip(full[q],row):
        assert (orig is None)==(rerun is None)
        if orig:
            assert orig==[rerun[0],rerun[1].split()[0],rerun[2]]
    return {"key":c["key"],"reply":q,"branches":row}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=['direct','traces'])
    a=p.parse_args()
    cases=read('cases.jsonl')
    audit=table('audit.jsonl') if a.action=='traces' else None
    path=Path(a.action+'.jsonl')
    done=set(table(path)) if path.exists() else set()
    engine=Engine()
    try:
        with path.open('a') as f:
            for i,c in enumerate(cases,1):
                if c["key"] in done: continue
                x=direct(c,engine) if a.action=='direct' else traces(c,engine,audit[c['key']])
                print(json.dumps(x,separators=(",",":")),file=f,flush=True)
                if i%20==0 or i==len(cases):print(i,engine.nodes,flush=True)
    finally:
        engine.close()


if __name__=='__main__':main()
