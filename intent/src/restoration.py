"""Create one-pawn twins with a latent chase by reallocating two pawn tempi."""
from __future__ import annotations

import argparse, json
from collections import Counter
from pathlib import Path
from statistics import median

import chess

from bench import AUDIT, REF, read
from plan import Engine, Goal, INF, MATE, pawn_challenges, pawn_sources, quiet, replay, solve, values
from twins import catalog, level, loss, same_except_pawn


def restore(root,i,j):
    """Omit move i. Play the double push j as two singles in slots i and j."""
    history=root.move_stack
    if i==j or (i-j)%2 or (len(history)-i)%2==0:return None
    omitted,doubled=history[i],history[j]
    if abs(doubled.to_square-doubled.from_square)!=16:return None
    if abs(omitted.to_square-omitted.from_square) not in (8,16):return None
    if chess.square_file(omitted.from_square)==chess.square_file(doubled.from_square):return None
    source=chess.Board()
    for idx,m in enumerate(history):
        if idx in (i,j):
            if source.piece_type_at(m.from_square)!=chess.PAWN:return None
            if chess.square_rank(m.from_square)!=(1 if source.turn else 6):return None
        source.push(m)
    mid=(doubled.from_square+doubled.to_square)//2
    a,b=sorted((i,j))
    t=chess.Board()
    for idx,m in enumerate(history):
        if idx==a:m=chess.Move(doubled.from_square,mid)
        elif idx==b:m=chess.Move(mid,doubled.to_square)
        elif idx>i and (m.from_square in (omitted.from_square,omitted.to_square)
                        or m.to_square in (omitted.from_square,omitted.to_square)):
            return None
        if m not in t.legal_moves or t.is_game_over():return None
        t.push(m)
    if t.is_game_over() or t.is_check() or not same_except_pawn(root,t,omitted.to_square,omitted.from_square):
        return None
    return t


def feature(b,m):
    t=b.copy()
    t.push(m)
    captures={q.uci() for q in t.generate_legal_moves(to_mask=chess.BB_SQUARES[m.to_square])
              if t.piece_type_at(q.from_square)!=chess.PAWN}
    return level(t,m.to_square),captures,pawn_sources(t,m.to_square,t.turn)


def options(root,m):
    base,pieces,origins=feature(root,m)
    if base>=2:return
    history=root.move_stack
    for i in range(len(history)-1,-1,-2):
        src=history[i].from_square
        for j in range(len(history)-1,-1,-2):
            t=restore(root,i,j)
            if not t or m not in t.legal_moves or not quiet(t,m):continue
            after,pieces2,origins2=feature(t,m)
            if pieces!=pieces2:continue
            t.push(m)
            if t.is_game_over():continue
            pushes=[q.uci() for q in pawn_challenges(t,m.to_square)
                    if q.from_square==src and not t.is_capture(q)]
            control=(after==base and history[i].to_square not in origins and src not in origins2)
            if not (after==2 and pushes) and not control:continue
            yield dict(i=i,j=j,original=history[i].uci(),split=history[j].uci(),base=base,
                       level=after,pieces=sorted(pieces),pushes=pushes,control=control)


def restored_catalog():
    result=[]
    for row in catalog():
        root=replay(row["history"])
        m=root.parse_uci(row["move"])
        opts=list(options(root,m))
        changed=[s for s in opts if not s["control"]]
        controls=[s for s in opts if s["control"]]
        if not changed:continue
        test=max(changed,key=lambda s:(min(s["i"],s["j"]),s["i"],s["j"]))
        control=min(controls,key=lambda s:(s["j"]!=test["j"],abs(s["i"]-test["i"]),-s["i"]),default=None)
        result.append(dict(key=row["key"],history=row["history"],move=row["move"],test=test,
                           control=control,immediate=row["test"]))
    return result


def restored_worlds(row):
    root=replay(row["history"])
    yield "game",root
    for name in ("test","control"):
        if row[name]:
            choice=row[name]
            b=restore(root,choice["i"],choice["j"])
            assert b
            yield name,b


def measure(row,e):
    result={"key":row["key"]}
    for name,b in restored_worlds(row):
        result[name]={}
        m=b.parse_uci(row['move'])
        for n in (REF,AUDIT):
            result[name][str(n)]=[e.search(b,n,pvlen=6)[0],e.search(b,n,moves=[m],pvlen=6)[0]]
        if name=="test":
            b.push(m)
            rms=[b.parse_uci(q) for q in row["test"]["pushes"]]
            result["reply"]=[e.search(b,AUDIT,pvlen=6)[0],e.search(b,AUDIT,moves=rms,pvlen=6)[0]]
            hold=Goal("stay",m.to_square,m.to_square,chess.KNIGHT)
            result["stationary"]=solve(b,hold,e,AUDIT,replies=rms,pvlen=6)
    return result


def summarize(items,results):
    delta=[]
    controls=[]
    paired=[]
    stationary=[]
    for row in items:
        z=results[row["key"]]
        try:
            increases=[loss(z["test"],n)-loss(z["game"],n) for n in (REF,AUDIT)]
            if "control" in z:
                ctrl=[loss(z["control"],n)-loss(z["game"],n) for n in (REF,AUDIT)]
                controls.append(ctrl)
                paired.append(increases)
        except ValueError:
            print("Mate excluded",row["key"])
            continue
        delta.append(increases)
        q=z["reply"][1][1].split()[0]
        free,forced=z["reply"]
        cost=free[0]-forced[0]
        k,r,u=values(z["stationary"][q])
        stationary.append((cost,u-k))
        label="unavailable" if k==-INF else ("mate" if abs(k)>MATE//2 else u-k)
        print(row["key"],row["test"]["original"],row["test"]["split"],q,
              "loss changes",increases,"reply delta",cost,"hold penalty",label)
    for name,d in (("restored",delta),("paired restored",paired),("control",controls)):
        if d:
            print(name,len(d),"median deep",median(v[1] for v in d),"both >=50",sum(min(v)>=50 for v in d),
                  "both >=100",sum(min(v)>=100 for v in d),"both <=0",sum(max(v)<=0 for v in d))
    print("Reply within 30",sum(c<=30 for c,d in stationary),
          "and holding penalty >=50",sum(c<=30 and d>=50 for c,d in stationary))


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    p.add_argument("--logic",action="store_true")
    args=p.parse_args()
    items=restored_catalog()
    print("Restored",len(items),"no other immediate capture",sum(not x['test']['pieces'] for x in items),
          "matched controls",sum(bool(x["control"]) for x in items),
          "also immediate twin",sum(bool(x["immediate"]) for x in items))
    print("Initial level",dict(Counter(x["test"]["base"] for x in items)))
    path=Path("restored.jsonl")
    if args.run:
        done={x['key'] for x in read(path)} if path.exists() else set()
        e=Engine()
        try:
            with path.open("a") as f:
                for x in items:
                    if x["key"] in done:continue
                    print(json.dumps(measure(x,e),separators=(",",":")),file=f,flush=True)
        finally:
            e.close()
    if not args.logic:summarize(items,{x["key"]:x for x in read(path)})
