"""Proof coverage and constructive failure cases for the static outpost test.

This is an exploratory diagnostic set from both sides of the same games.
A cooperative legal witness refutes 'never'. It does not establish good play.
"""
from collections import Counter
import json, sys

import chess

from bench import read
from plan import HoldSquare, file_of, pawn_challenges, pawn_sources, partitions, quiet, replay


def cheap_order(b):
    return sorted(b.legal_moves,key=lambda m:(not quiet(b,m),m.uci()))


def challenge_in_three(b,target):
    """Find q, x, z with the knight staying, z a legal pawn challenge.

    Cooperative witness only. Excludes the trivial immediate capture branch.
    """
    for q in cheap_order(b):
        if q.to_square==target:
            continue
        b.push(q)
        try:
            if b.is_game_over():continue
            for x in cheap_order(b):
                if x.from_square==target:
                    continue
                b.push(x)
                try:
                    hit=next(pawn_challenges(b,target),None)
                    if hit and not b.is_game_over():
                        return " ".join(m.uci() for m in (q,x,hit))
                finally:
                    b.pop()
        finally:
            b.pop()
    return None


def guard_stats(b,target):
    """Can geometry alone distinguish keeping a knight from retaking?

    Use one named pawn backup at a time, and measure whether at least one
    pawn can serve as backup. No preference assumption or value estimates.
    """
    helpers=sorted(b.attackers(not b.turn,target) & b.pawns)
    if not helpers: return None
    goals=[HoldSquare(target,chess.KNIGHT)] + [HoldSquare(target,chess.KNIGHT,s) for s in helpers]
    qcount=0
    feasible=[0]*len(goals)
    for q in list(b.legal_moves):
        b.push(q)
        try:
            if b.is_game_over():
                return None
            masks=partitions(b,goals)
            for mask in masks:
                assert not mask[0] or all(mask)
            for i in range(len(goals)):
                feasible[i]+=any(sig[i] for sig in masks)
            qcount+=1
        finally:
            b.pop()
    return qcount,feasible[0],max(feasible[1:])


def probe(x):
    b=replay(x["history"])
    target=b.push_uci(x["move"]).to_square
    sources=pawn_sources(b,target,b.turn)
    min_takes=min((abs(file_of(s)-file_of(t)) for s in sources for t in sources[s]),default=None)
    immediate=bool(list(pawn_challenges(b,target)))
    assert immediate==bool(x["pushes"])
    assert (min_takes==0)==bool(x["direct"])
    witness=challenge_in_three(b,target) if not immediate else None
    if not sources:
        assert not witness
    return dict(min_takes=min_takes, immediate=immediate, witness=witness, guards=guard_stats(b,target),
                now_capture=bool(x["piece_captures"]) or any(q.to_square==target for q in pawn_challenges(b,target)))


def summarize(xs,results):
    assert len(xs)==len(results)
    print("Posts",len(xs),"unique boards with destination",len({(replay(x["history"]).epd(),x["move"]) for x in xs}))
    print("Min required captures, None = impossible",Counter(r['min_takes'] for r in results))
    d5=[r for x,r in zip(xs,results) if x['dest']=="d5"]
    print("d5 posts",len(d5),"no immediate challenge",sum(not r['immediate'] for r in d5),
          "certified",sum(r['min_takes'] is None for r in d5))
    for name, subset in [
        ("No legal pawn reply now",[r for r in results if not r['immediate']]),
        ("No current straight-file path",[r for r in results if r['min_takes']!=0]),
        ("No sources",[r for r in results if r['min_takes']==None])]:
        print(name,len(subset),"immediate counterexamples",sum(r['immediate'] for r in subset),
              "additional legal 3-ply counterexamples",sum(bool(r['witness']) for r in subset))
    for name,subset in [("Supported",results),("Supported and no immediate capture",[r for r in results if not r['now_capture']]),
                        ("Supported, no capture or pawn challenge",[r for r in results if not r['now_capture'] and not r['immediate']])]:
        gs=[r['guards'] for r in subset if r['guards']]
        print(name,len(gs),"all-q hard",sum(a==n for n,a,s in gs),"all-q backup",sum(s==n for n,a,s in gs),
              "some q distinguishes",sum(s>a for n,a,s in gs))


if __name__=="__main__":
    xs=read("posts.jsonl")
    if "--run" in sys.argv:
        with open("structural.jsonl","w") as f:
            for x in xs:
                print(json.dumps(probe(x),separators=(",",":")),file=f,flush=True)
    summarize(xs,read("structural.jsonl"))
