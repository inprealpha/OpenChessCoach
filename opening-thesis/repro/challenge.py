"""Build a fixed opening-contrast catalogue from early January only."""
from screen import *
from collections import defaultdict,Counter
VALUE={1:1,2:3,3:3,4:5,5:9,6:99}
def pressure(b,m,p):
    if not b.is_legal(chess.Move.from_uci(m)):return None
    z=after(b,m); reply=chess.Move.from_uci(p)
    if not z.is_legal(reply) or z.is_en_passant(reply):return None
    target=chess.Move.from_uci(m).to_square
    kind=z.piece_type_at(reply.from_square)
    original=z.piece_type_at(target)
    if z.is_capture(reply):
        victim=z.piece_type_at(reply.to_square)
        label='capture'
    else:
        victim=original
        label='attack'
    z.push(reply)
    if label=='attack' and not z.attacks_mask(reply.to_square)&chess.BB_SQUARES[target]:return None
    pawn=bool(z.attackers_mask(not z.turn,reply.to_square)&z.pawns)
    return (label,original,kind,victim,pawn)
def evaluate(line,m,eng=None,max_nodes=40000):
    b=board(line)
    easy=evaluation(b,m,2200)
    if not easy or easy[0]<75:return
    mid=evaluation(b,m,10500)
    if not mid or mid[0]<65 or not mid[-1]:return
    if mid[0]<85 and not pressure(b,m,mid[-1][0]):return
    if max_nodes==10500:deep=mid
    else:deep=evaluation(b,m,max_nodes,eng)
    if not deep:return
    loss,base,pv,resp=deep
    if not (-130<=base<=140 and loss>=65 and base-loss<=20 and resp):return
    sig=pressure(b,m,resp[0])
    if not sig:return
    return dict(loss=loss,base=base,best=pv,answer=resp,signature=sig,mid_loss=mid[0])
def control(line,m,eng=None):
    b=board(line)
    mid=evaluation(b,m,10500,eng)
    if not mid or mid[0]>45 or abs(mid[1]-mid[0])>=120:return
    deep=evaluation(b,m,40000,eng)
    if not deep or deep[0]>45 or abs(deep[1]-deep[0])>=120:return
    return dict(loss=deep[0],base=deep[1],best=deep[2],answer=deep[3])
def make(eng=None,max_nodes=40000):
    choices=options()
    pool=events()
    t={}
    for (line,m),args in pool.items():
        result=evaluate(line,m,eng,max_nodes)
        if result:
            result.update(line=line,m=m,players=args[0],hits=args[1],n=args[2],parent_n=args[3],control={})
            t[line,m]=result
    print('credible targets',len(t),Counter(item['signature'][0] for item in t.values()),flush=True)
    origins=defaultdict(Counter)
    for pc,opts in choices.items():
        for line,m,alts,count in opts:
            if (line,m) in t:origins[line,m].update(alts.keys())
    safe={}
    if not eng:
        for (line,m),alts in origins.items():
            for s in alts:
                a=line[:-1]+(s,)
                if (a,m) not in safe:safe[a,m]=control(a,m,None)
                if safe[a,m]:t[line,m]['control'][s]=safe[a,m]
    else:
        for (line,m),alts in origins.items():
            for s in alts:
                a=line[:-1]+(s,)
                if (a,m) not in safe:safe[a,m]=control(a,m,eng)
                if safe[a,m]:t[line,m]['control'][s]=safe[a,m]
    print('control lines',len(safe),'accepted',sum(bool(x) for x in safe.values()),flush=True)
    accepted={k:v for k,v in t.items() if v['control']}
    def valid(v):
        return sum(any(s in t[line,m]['control'] for s in alts) for line,m,alts,n in v if (line,m) in t)
    print('candidate',len(accepted),'pooled',sum(valid(l) for l in choices.values()),'eligible',sum(bool(valid(l)) for l in choices.values()))
    for k,v in list((t if not accepted else accepted).items())[:45]:
        print(v['players'],v['signature'][0],*v['line'],v['m'],v['loss'],v['base'],v['best'][0],v['answer'][0],list(v['control'])[:3])
    return accepted
def metadata(t):
    # Restrict all population frequency counts to pre-cutoff games.
    rows=load()
    seen,children=prefix_counts(rows)
    for (line,m),r in t.items():
        b=board(line)
        bb=after(b,m)
        full=line+(b.san(chess.Move.from_uci(m)),)
        r['answer_hits']=seen[full+(bb.san(chess.Move.from_uci(r['answer'][0])),)]
        assert seen[line]==r['n'] and seen[full]==r['hits'] and seen[line[:-1]]==r['parent_n']
        lookup={}
        for s in children[line[:-1]]:
            pos=board(line[:-1]+(s,))
            if pos.is_legal(chess.Move.from_uci(m)):
                played=seen[line[:-1]+(s,pos.san(chess.Move.from_uci(m)))]
                total=seen[line[:-1]+(s,)]
                lookup[s]=[played,total]
        r['rates']=lookup
    return list(t.values())
if __name__=='__main__':
    if '--build' in sys.argv:
        with Engine() as eng:t=make(eng)
        with open('catalog.json','w') as f:json.dump(metadata(t),f,separators=(',',':'))
    else:
        make(max_nodes=10500 if '--mid' in sys.argv else 40000)
