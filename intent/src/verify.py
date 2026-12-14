"""Check every stored legal path and obligation. Does not prove engine estimates."""
from __future__ import annotations

import argparse
import json


from demo import GOALS, board
from bench import record_path
from plan import Goal, groups, partitions, price, propose, quiet, replay, values
from report import all_items, table


def trace(b, result, allowed=None):
    cp,pv,depth=result
    assert isinstance(cp,int) and isinstance(depth,int) and depth>=1
    steps=pv.split()
    assert steps
    if allowed is not None:
        assert b.parse_uci(steps[0]) in allowed
    for s in steps:
        b.push_uci(s)
    for _ in steps:
        b.pop()
    return len(steps)


def verify_case(c, rows, audit=None):
    b=replay(c['history'])
    a=b.parse_uci(c['played'])
    now=b.parse_uci(c['now'])
    goal=Goal(**c['goal'])
    assert a!=now and quiet(b,a) and quiet(b,now)
    assert propose(b,now)==goal and goal.holds(b,now) and not goal.holds(b,a)
    b.push(a)
    queries=[rows["skim"],rows["full"]]
    if audit:queries.append(audit["full"])
    paths=0
    for selector in ("pv1","pv4"):
        for pv in rows[selector]:
            paths+=trace(b,pv)
    for block in queries:
        assert set(block)=={m.uci() for m in b.legal_moves}
        assert abs(price(block)[3])<100_000
    for m in list(b.legal_moves):
        b.push(m)
        buckets=groups(b,goal)
        for block in queries:
            for r,legal in zip(block[m.uci()],buckets):
                assert bool(r)==bool(legal)
                if r: paths+=trace(b,r,legal)
        b.pop()
    return paths


def verify_demo(rec):
    b=board(rec["change"])
    trace(b,rec["best"])
    trace(b,rec["nd5"],[b.parse_san("Nd5")])
    b.push_san("Nd5")
    plans=rec["goals"]
    for name in GOALS:
        assert set(plans[name])=={m.uci() for m in b.legal_moves}
    n=0
    for q in list(b.legal_moves):
        b.push(q)
        buckets=partitions(b,GOALS.values())
        assert (True,False) not in buckets
        us=set()
        for i,name in enumerate(GOALS):
            pair=plans[name][q.uci()]
            us.add(values(pair)[2])
            for r,flag in zip(pair,[True,False]):
                legal=[m for sig,moves in buckets.items() if sig[i]==flag for m in moves]
                assert bool(r)==bool(legal)
                if r:n+=trace(b,r,legal)
        assert len(us)==1
        b.pop()
    assert price(plans["same knight"])[0]>=price(plans["e4 backup"])[0]
    return n


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--partial", action="store_true")
    a=parser.parse_args()
    items,deep=all_items()
    audits={c["key"]:x for c,r,x in deep}
    names=set(c['key'] for c,r in items)
    assert a.partial or len(names)==len(audits)==205
    assert len(names)==len(items)
    plies=sum(verify_case(c,r,audits.get(c['key'])) for c,r in items)
    print(len(items),"positions,",len(deep),"audited,",plies,"legal benchmark plies replayed")
    direct,traces=table("direct.jsonl"),table("traces.jsonl")
    if not a.partial:assert set(direct)==set(traces)==names
    extra=0
    for c,r,audit in deep:
        k=c['key']
        b=replay(c['history'])
        if k in direct:
            extra+=trace(b,direct[k]['free'])
            extra+=trace(b,direct[k]['delay'],[b.parse_uci(c['played'])])
            extra+=trace(b,direct[k]['now'],[b.parse_uci(c['now'])])
        if k in traces:
            x=traces[k]
            assert x["reply"]==price(audit["full"])[1]
            b.push_uci(c['played'])
            b.push_uci(x['reply'])
            for stored,original,eligible in zip(x['branches'],audit["full"][x['reply']],groups(b,Goal(**c['goal']))):
                assert bool(stored)==bool(original)==bool(eligible)
                if stored:
                    assert [stored[0],stored[1].split()[0],stored[2]]==original
                    extra+=trace(b,stored,eligible)
    print(extra,"additional root and witness plies replayed")
    if not a.partial:
        demos=[json.loads(row) for row in open(record_path("demo.jsonl"))]
        print(sum(verify_demo(rec) for rec in demos),"demo plies replayed across",len(demos),"siblings")


if __name__=="__main__":main()
