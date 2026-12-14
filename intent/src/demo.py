"""A legal one-pawn twin and two meanings of holding a square."""
from __future__ import annotations

import argparse, json

import chess
from bench import record_path
from plan import Engine, HoldSquare, ordinary, pawn_challenges, pawn_sources, price, solve_together, sq

PREFIX = "e4 c5 Nc3 d6 Nge2 Nc6 d4 cxd4 Nxd4 {} Ndb5 a6 Na3 b5"
TARGET = chess.D5
GOALS = {
    "same knight": HoldSquare(TARGET,chess.KNIGHT),
    "e4 backup": HoldSquare(TARGET,chess.KNIGHT,chess.E4),
}


def board(change="e5", moves=""):
    b=chess.Board()
    for san in (PREFIX.format(change)+" "+moves).split():
        b.push_san(san)
    return b


def render(b, result):
    if result is None:
        return None
    seq = [chess.Move.from_uci(u) for u in result[1].split()]
    text = b.variation_san(seq)
    return [result[0],text,result[2]]


def measure(engine, change, n):
    b=board(change)
    best=engine.search(b,n*2,pvlen=9)[0]
    proposed=engine.search(b,n*2,moves=[b.parse_san("Nd5")],pvlen=9)[0]
    b.push_san("Nd5")
    record={
        "change":change,"nodes_per_group":n, "best":best, "nd5":proposed,
        "pushes":[m.uci() for m in pawn_challenges(b,TARGET)],
        "sources":{sq(s):[sq(t) for t in ts] for s,ts in pawn_sources(b,TARGET,chess.BLACK).items()},
        "goals":{},
    }
    record["goals"]=solve_together(b,GOALS,engine,n,pvlen=7)
    return record


def show(record):
    change=record["change"]
    b=board(change)
    print("5..."+change,record["nodes_per_group"],"best",render(b,record["best"]),"Nd5",render(b,record["nd5"]))
    b.push_san("Nd5")
    print("  pawn sources",record["sources"],"direct",[b.san(b.parse_uci(u)) for u in record["pushes"]])
    for name, rows in record["goals"].items():
        t,q,c,v=price(rows)
        print(" ",name,"blocked",sum(not r[0] for r in rows.values()),"of",len(rows),"v",v,"T",t,"witness",b.san(b.parse_uci(q)),"c",c)
        targets=ordinary(rows)[:3]+[q]
        for x in ["Be6","Nf6","Nge7","f5","e6","exd5","Nxd5","b4"]:
            try:
                targets.append(b.parse_san(x).uci())
            except ValueError:
                continue
        for u in dict.fromkeys(targets):
            san=b.san(b.parse_uci(u))
            b.push_uci(u)
            print("   ",san, *(render(b,r) for r in rows[u]))
            b.pop()


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    p.add_argument("--out",default="demo.jsonl")
    p.add_argument("--nodes",type=int,default=65536)
    p.add_argument("--changes",default="e5,e6,b6,g6,Nf6")
    a=p.parse_args()
    if a.run:
        engine=Engine()
        try:
            with open(a.out,"w") as out:
                for change in a.changes.split(","):
                    rec=measure(engine,change,a.nodes)
                    print(json.dumps(rec,separators=(",",":")),file=out,flush=True)
                    show(rec)
        finally:
            engine.close()
    else:
        for row in open(record_path(a.out)): show(json.loads(row))


if __name__=="__main__":
    main()
