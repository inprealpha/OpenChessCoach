"""Find tightly matched legal histories for testing whether a lesson transfers."""
from __future__ import annotations

import argparse, json
from collections import Counter
from pathlib import Path
from statistics import mean, median

import chess

from bench import AUDIT, REF, read
from plan import Engine, MATE, digest, file_of, pawn_challenges, pawn_sources, quiet, relative_rank, replay


def level(b,target):
    """b after landing, opponent to move. An ordinal feature, never a value."""
    moves=list(pawn_challenges(b,target))
    if any(m.to_square==target for m in moves):return 3
    if moves:return 2
    return int(any(file_of(s)==file_of(t) for s,ts in pawn_sources(b,target,b.turn).items() for t in ts))


def other_push(b,m):
    if (b.piece_type_at(m.from_square)!=chess.PAWN or relative_rank(m.from_square,b.turn)!=2
        or file_of(m.from_square)!=file_of(m.to_square)):
        return None
    distance=relative_rank(m.to_square,b.turn)-2
    step=8 if b.turn else -8
    alt=chess.Move(m.from_square,m.from_square+step*(3-distance))
    return alt if alt in b.legal_moves else None


def same_except_pawn(b,t,old,new):
    color=not b.turn
    if b.turn!=t.turn or b.castling_rights!=t.castling_rights:
        return False
    ep=lambda p:p.ep_square if p.has_legal_en_passant() else None
    if ep(b)!=ep(t) or b.halfmove_clock!=t.halfmove_clock or b.fullmove_number!=t.fullmove_number:
        return False
    if b.piece_at(old)!=chess.Piece(chess.PAWN,color) or t.piece_at(new)!=chess.Piece(chess.PAWN,color):
        return False
    if b.piece_at(new) or t.piece_at(old):return False
    return all(b.piece_at(s)==t.piece_at(s) for s in chess.SQUARES if s not in (old,new))


def replace_push(root,i):
    history=root.move_stack
    b=chess.Board()
    for m in history[:i]:b.push(m)
    m=history[i]
    other=other_push(b,m)
    if not other or b.turn==root.turn:return None
    old,new=m.to_square,other.to_square
    b.push(other)
    for u in history[i+1:]:
        if u.from_square in (old,new) or u.to_square in (old,new):return None
        if b.is_game_over() or u not in b.legal_moves:return None
        b.push(u)
    if b.is_game_over() or b.is_check() or not same_except_pawn(root,b,old,new):
        return None
    return b


def sibling_options(root,m):
    if m not in root.legal_moves or not quiet(root,m) or root.piece_type_at(m.from_square)!=chess.KNIGHT:
        raise ValueError("Need the original quiet knight proposal")
    original=root.copy()
    original.push(m)
    base=level(original,m.to_square)
    ancestors=pawn_sources(original,m.to_square,original.turn)
    for i,prev in reversed(list(enumerate(root.move_stack))):
        if (len(root.move_stack)-i)%2==0:continue
        if abs(prev.to_square-prev.from_square) not in (8,16):continue
        alt=replace_push(root,i)
        if not alt or m not in alt.legal_moves or not quiet(alt,m):continue
        changed=alt.move_stack[i]
        alt.push(m)
        if alt.is_game_over():continue
        after=level(alt,m.to_square)
        candidates=pawn_sources(alt,m.to_square,alt.turn)
        unrelated=prev.to_square not in ancestors and changed.to_square not in candidates
        yield dict(index=i,original=prev.uci(),change=changed.uci(),base=base,level=after,unrelated=unrelated)


def select(x):
    root=replay(x["history"])
    m=root.parse_uci(x['move'])
    options=list(sibling_options(root,m))
    changed=[u for u in options if u['level']>u['base']]
    placebos=[u for u in options if u['level']==u['base'] and u["unrelated"]]
    intervention=max(changed,key=lambda u:(u['level'],u['index']),default=None)
    chosen=None
    if intervention:
        moment=intervention['index']
        chosen=min(placebos,key=lambda u:(abs(u['index']-moment),-u['index']),default=None)
    return {"key":digest(root.epd(),m.uci())[:16],"history":x["history"],"move":x["move"],
            "total":len(options),"higher":len(changed),"lower":sum(u['level']<u['base'] for u in options),
            "test":intervention,"control":chosen}


def catalog():
    seen=set()
    result=[]
    for x in read('posts.jsonl'):
        key=(replay(x["history"]).epd(),x["move"])
        if key in seen:continue
        seen.add(key)
        result.append(select(x))
    return result


def overview(items):
    tests=[x for x in items if x["test"]]
    print("Unique landings",len(items),"any sibling",sum(bool(x['total']) for x in items),
          "total legal twins",sum(x['total'] for x in items),"any movement",
          sum(bool(x['higher'] or x['lower']) for x in items),"increased",len(tests),
          "with control",sum(bool(x["control"]) for x in tests))
    print("Transitions",dict(Counter((x['test']['base'],x['test']['level']) for x in tests)))
    print("Distance in unchanged intervening plies",
          dict(Counter(len(x["history"].split())-1-x['test']['index'] for x in tests)))


def worlds(x):
    root=replay(x["history"])
    yield "game",root
    for name in ('test','control'):
        if x[name]:
            alt=replace_push(root,x[name]['index'])
            assert alt and alt.move_stack[x[name]['index']].uci()==x[name]['change']
            yield name,alt


def evaluate(x,e):
    result={"key":x["key"]}
    for name,b in worlds(x):
        result[name]={}
        for n in (REF,AUDIT):
            m=b.parse_uci(x["move"])
            result[name][str(n)]=[e.search(b,n,pvlen=6)[0],e.search(b,n,moves=[m],pvlen=6)[0]]
    return result


def loss(world,n):
    a,b=world[str(n)]
    if abs(a[0])>MATE//2 or abs(b[0])>MATE//2:raise ValueError("Mate requires separate reporting")
    return a[0]-b[0]


def report(items,results):
    measures=[]
    for x in items:
        if not x["test"]:continue
        z=results[x["key"]]
        try:
            d=[loss(z['test'],n)-loss(z['game'],n) for n in (REF,AUDIT)]
            c=([loss(z['control'],n)-loss(z['game'],n) for n in (REF,AUDIT)] if "control" in z else None)
        except ValueError:
            print("Excluded mate",x['key'])
            continue
        measures.append((x,d,c))
    print("Available",len(measures),"with matched controls",sum(bool(c) for x,d,c in measures))
    for label,sample in [
        ('test',[d for x,d,c in measures]),
        ('test excluding d5 lesson',[d for x,d,c in measures if x["key"]!="b48d705f0d1ecffc"]),
        ('matched tests excluding d5 lesson',[d for x,d,c in measures if x["key"]!="b48d705f0d1ecffc" and c]),
        ('controls excluding d5 lesson',[c for x,d,c in measures if x["key"]!="b48d705f0d1ecffc" and c]),
        ('test with control',[d for x,d,c in measures if c]),
        ('control',[c for x,d,c in measures if c]),
        ('paired difference',[[a-b for a,b in zip(d,c)] for x,d,c in measures if c]),
        ('immediate capture',[d for x,d,c in measures if x["test"]["level"]==3]),
        ('other',[d for x,d,c in measures if x["test"]["level"]<3]),
    ]:
        if sample:
            vals=[v[1] for v in sample]
            print(label,len(sample),"median/mean deep",median(vals),round(mean(vals),1),
                  "both at least 100",sum(min(v)>=100 for v in sample),
                  "both <=0",sum(max(v)<=0 for v in sample))
    for x,d,c in measures:
        if x["move"]=="c3d5" or min(d)>=100 or max(d)<=0:
            print(x["key"],x['move'],x["test"]["original"],"to",x["test"]["change"],"increases",d,c)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    p.add_argument("--logic",action="store_true")
    args=p.parse_args()
    items=catalog()
    overview(items)
    path=Path("twins.jsonl")
    if args.run:
        done={x['key'] for x in read(path)} if path.exists() else set()
        e=Engine()
        try:
            with path.open('a') as f:
                for x in items:
                    if not x['test'] or x['key'] in done:continue
                    print(json.dumps(evaluate(x,e),separators=(",",":")),file=f,flush=True)
        finally:
            e.close()
    if not args.logic:
        report(items,{r['key']:r for r in read(path)})


if __name__=="__main__":main()
