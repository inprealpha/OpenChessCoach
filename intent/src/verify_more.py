"""Replay the optional studies. Numerical reproducibility needs an engine rerun."""
import argparse
from collections import Counter

import chess

from bench import AUDIT, REF, read
from demo import board
from deterrence import analyze as deterrence
from exchange_coverage import recover
from plan import Goal, groups, partitions, pawn_challenges, price, replay
from probe_posts import probe
from report import table
from restoration import restored_catalog, restored_worlds
from sensitivity import alternate
from study import scorebook
import tempo
import timing
from twins import catalog, worlds
from verify import trace
from witness import validate


def check_studies():
    plies=Counter()
    choices={(c,p):r for c,p,r in scorebook()}
    books=read('study.jsonl')
    for row in books:
        change,path=row['change'],row['path']
        b=board(change,path)
        assert set(row["scores"])=={"free",*choices[(change,path)]}
        for label,rec in row["scores"].items():
            plies["selected lines"]+=trace(b,rec,None if label=="free" else [b.parse_san(label)])
    for row in read('deterrence.jsonl'):
        deterrence(row)
        for q,entry in row["answers"].items():
            b=board("e5","Nd5 Nf6")
            b.push_uci(q)
            for v in ("capture","other"):
                if entry[v]:plies["capture groups"]+=trace(b,entry[v])
    return plies


def check_tempo():
    count=0
    tempo.logic()
    for row in read("tempo.jsonl"):
        for path,lines in row["roots"].items():
            b=tempo.position(path)
            for label,v in lines.items():
                count+=trace(b,v,None if label=="free" else [b.parse_san(label)])
        for q,scores in row["groups"].items():
            b=tempo.position("Rg1 "+q)
            masks=partitions(b,tempo.GOALS)
            for label,v in scores.items():
                signature=(label=="bishop",label=="g4")
                count+=trace(b,v,masks[signature])
    return count


def check_sensitivity():
    n=0
    results=table("sensitivity.jsonl")
    for c in read("cases.jsonl"):
        choice=alternate(c)
        if not choice:continue
        row=results[c["key"]]
        b=replay(c["history"])
        b.push_uci(c["played"])
        ordinary=Goal(**c["goal"])
        for q in list(b.legal_moves):
            b.push(q)
            if row["same"]:
                assert groups(b,ordinary)==groups(b,choice)
            else:
                for label,g in [("literal",ordinary),("other",choice)]:
                    for rec,legal in zip(row["result"][label][q.uci()],groups(b,g)):
                        assert bool(rec)==bool(legal)
                        if rec:n+=trace(b,rec,legal)
            b.pop()
    return n


def check_structure(slow):
    xs,rs=read('posts.jsonl'),read('structural.jsonl')
    assert len(xs)==len(rs)
    n=0
    for x,r in zip(xs,rs):
        if slow:assert probe(x)=={**r,"guards":tuple(r["guards"]) if r["guards"] else None}
        b=replay(x["history"])
        m=b.push_uci(x["move"])
        n+=1
        assert bool(list(pawn_challenges(b,m.to_square)))==r["immediate"]
        if r["witness"]:
            q,w,z=r["witness"].split()
            assert b.push_uci(q).to_square!=m.to_square
            assert b.push_uci(w).from_square!=m.to_square
            assert b.parse_uci(z) in pawn_challenges(b,m.to_square)
            n+=3
    return n


def check_twins(restored):
    if restored:
        items=restored_catalog()
        results=table('restored.jsonl')
        maker=restored_worlds
    else:
        items=[x for x in catalog() if x["test"]]
        results=table('twins.jsonl')
        maker=worlds
    assert {x["key"] for x in items}==set(results)
    n=0
    for x in items:
        row=results[x["key"]]
        for label,b in maker(x):
            m=b.parse_uci(x["move"])
            for budget in (REF,AUDIT):
                free,specific=row[label][str(budget)]
                n+=trace(b,free)+trace(b,specific,[m])
            if label=="test" and restored:
                b.push(m)
                rms=[b.parse_uci(q) for q in x["test"]["pushes"]]
                free,forcing=row["reply"]
                n+=trace(b,free)+trace(b,forcing,rms)
                goal=Goal("stay",m.to_square,m.to_square,chess.KNIGHT)
                for q,pair in row["stationary"].items():
                    assert b.parse_uci(q) in rms
                    b.push_uci(q)
                    for result,eligible in zip(pair,groups(b,goal)):
                        assert bool(result)==bool(eligible)
                        if result:n+=trace(b,result,eligible)
                    b.pop()
    return n


def check_exchanges():
    n=0
    for z in read("exchange-check.jsonl"):
        x=z["test"]
        b=recover(x)
        free,forced=z["before_reply"]
        n+=trace(b,free)+trace(b,forced,[b.parse_uci(x["reply"])])
        b.push_uci(x["reply"])
        free,pin,retake=z["before_choice"]
        n+=trace(b,free)+trace(b,pin,[b.parse_uci(x["pin"])])+trace(b,retake,[b.parse_uci(x["retake"])])
        for mode in ("pin","retake"):
            b.push_uci(x[mode])
            free,forced=z[mode]
            n+=trace(b,free)+trace(b,forced,[b.parse_uci(x["capture"])])
            b.pop()
    return n


def check_latency():
    refs=table("reference.jsonl")
    results=read("baselines.jsonl")
    assert {x["key"] for x in results}==set(refs)
    for row in results:
        for name,v in row.items():
            if name in ("key","timed"):continue
            qs=v[0]
            assert len(set(qs))==len(qs)
            assert set(qs)<=set(refs[row["key"]]["full"])


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--slow",action="store_true",help="Regenerate structural proofs and cooperative counterexamples")
    p.add_argument("--partial",action="store_true")
    a=p.parse_args()
    totals=check_studies()
    totals['meaning variants']=check_sensitivity()
    totals['outpost witnesses']=check_structure(a.slow)
    totals['verified pawn captures']=validate(read('witnesses.jsonl'))
    if not a.partial:
        totals['tempo']=check_tempo()
        totals['timing lesson']=timing.verify(read('timing.jsonl'))
        totals['exchange screens']=check_exchanges()
        totals['single pushes']=check_twins(False)
        totals['restored pushes']=check_twins(True)
        check_latency()
    print("Verified plies",sum(totals.values()),dict(totals))
