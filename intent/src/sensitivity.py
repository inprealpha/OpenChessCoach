"""Explore how much a single clarification can change a timing answer."""
from __future__ import annotations

import argparse, json
from collections import Counter
from dataclasses import replace
from pathlib import Path
import chess

from bench import REF, read
from plan import AnyHomeMinor, Engine, Goal, groups, partitions, price, replay, solve_together
from report import table


def alternate(c):
    literal=Goal(**c['goal'])
    a=chess.Move.from_uci(c['played'])
    if literal.kind=="develop":return AnyHomeMinor()
    if literal.kind in ('space','lever','passed') and literal.src==a.from_square:
        return replace(literal,src=a.to_square)
    return None


def lever_cases(cases):
    counts=Counter()
    for c in cases:
        g=Goal(**c["goal"])
        if g.kind!="lever":continue
        b=replay(c["history"])
        actor=b.turn
        origins=chess.BB_PAWN_ATTACKS[actor][g.dst] & b.pawns & b.occupied_co[not actor]
        assert origins
        b.push_uci(c['played'])
        changes=0
        for q in list(b.legal_moves):
            b.push(q)
            if groups(b,g)[0]:
                counts["literal available"]+=1
                if not (origins & b.pawns & b.occupied_co[not actor]):
                    counts["no original pawn contact"]+=1
                    changes+=1
            b.pop()
        counts["lever questions"]+=1
        counts["at least one changed reply"]+=bool(changes)
    print("Literal move versus contacting its original target",dict(counts))


def analyze(c,e):
    b=replay(c['history'])
    g=Goal(**c["goal"])
    alt=alternate(c)
    a=b.parse_uci(c["played"])
    already=alt.holds(b,a)
    b.push(a)
    plans={"literal":g,"other":alt}
    same=True
    for q in list(b.legal_moves):
        b.push(q)
        if any(s!=t for s,t in partitions(b,plans.values())):
            same=False
        b.pop()
    if same:
        return {"key":c["key"],"same":True,"already":already}
    result=solve_together(b,plans,e,REF)
    return {"key":c["key"],"same":False,"already":already,"result":result}


def summarize(cases,results,reference):
    labels=Counter()
    for c in cases:
        k=c["key"]
        if not alternate(c):continue
        row=results[k]
        if row["same"]:
            narrow=broad=reference[k]["full"]
        else:
            narrow,broad=(row["result"][name] for name in ("literal","other"))
        if price(narrow)[3]!=price(broad)[3]:raise ValueError("Mismatched ordinary anchors")
        n=price(narrow)[0]
        alt=price(broad)[0]
        if c["goal"]["kind"]=="develop":
            assert n>=alt
            labels["all"]+=1
            labels["already develops another"]+=row["already"]
            labels["different sets"]+=not row["same"]
            labels["narrow >=50"]+=n>=50
            labels["broad >=50"]+=alt>=50
            labels["warning flips"]+=n>=50>alt
            labels["strong flip"]+=n>=70 and alt<=30
            labels["flip without prior development"]+=n>=50>alt and not row["already"]
        else:
            print("Two-stage alternative",k,c["played"],c["now"],"literal",n,"by destination",alt,
                  "legal after q",sum(bool(p[0]) for p in broad.values()),"of",len(broad))
    print("Development readings",dict(labels))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    args=p.parse_args()
    cases=read("cases.jsonl")
    path=Path("sensitivity.jsonl")
    if args.run:
        done=set(table(path)) if path.exists() else set()
        e=Engine()
        try:
            with path.open("a") as f:
                for c in cases:
                    if c["key"] in done or not alternate(c):continue
                    row=analyze(c,e)
                    print(json.dumps(row,separators=(",",":")),file=f,flush=True)
        finally:
            e.close()
    lever_cases(cases)
    summarize(cases,table(path),table("reference.jsonl"))


if __name__=="__main__": main()
