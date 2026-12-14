"""Independent offline stress test. No Engine grades used by the detector."""
import chess
import chess.engine
import hashlib
import json
import math
import os
import statistics
import sys
import time
from pathlib import Path
from collections import Counter,defaultdict
from detector import compact

def chance(cp):
    return 2/(1+math.exp(-.00368208*max(-1000,min(1000,cp))))-1

def grade(best, after, uci):
    if best['move']==uci or after['mate']==0: return 'top'
    delta = chance(best['cp'])-chance(-after['cp'])
    if delta>=.3: return 'blunder'
    if delta>=.2 or (best['cp']+after['cp']>=300 and (after['mate'] is None or after['mate']>=0)): return 'mistake'
    return 'inaccuracy' if delta>=.1 else 'good'

def key(pos): return hashlib.sha256(pos.encode()).hexdigest()[:24]

def boards(pattern):
    before_a,before_b,habit,answer=pattern
    def play(pos,move):
        board=chess.Board(pos+' 0 1')
        board.push_uci(move)
        return compact(board)
    a=play(before_a,habit)
    b=play(before_b,habit)
    return before_a,a,before_b,b,play(b,answer)

def summ(pattern,cache):
    a0,a,b0,b,c=[cache[key(p)] for p in boards(pattern)]
    ga,gb,gc=grade(a0,a,pattern[2]),grade(b0,b,pattern[2]),grade(b,c,pattern[3])
    good=('top','good')
    bad=('mistake','blunder')
    below=chance(b0['cp'])-chance(c['cp']) # after reply now original player to move
    return dict(total=True,usual_sound=ga in good,repeat_sound=gb in good,repeat_bad=gb in bad,
        follow_sound=gc in good,follow_bad=gc in bad,follow_top=gc=='top',follow_blunder=gc=='blunder',
        swing=ga in good and gb in bad and gc in good,
        swing_inaccuracy=ga in good and gb not in good and gc in good,
        swing_realized=ga in good and gb in bad and gc in good and below>=.2,
        cost_10pp=below>=.2,non_worse=below<.1,
        both_sound=ga in good and gb in good,
        reply_makes_better=below<=-.1)

def engine_score(engine,p,nodes):
    b=chess.Board(p+' 0 1')
    if b.is_checkmate(): return dict(depth=0,cp=-2100,mate=0,move='-')
    if b.is_stalemate(): return dict(depth=0,cp=0,mate=None,move='-')
    res=engine.analyse(b,chess.engine.Limit(nodes=nodes),game=object(),info=chess.engine.INFO_ALL)
    score=res['score'].relative
    cp=score.score()
    m=score.mate()
    if m is not None: cp=(21-min(10,abs(m)))*100*(1 if m>0 else -1)
    return dict(depth=res['depth'],cp=cp,mate=m,move=res['pv'][0].uci())

def summary(rows,cache):
    out=defaultdict(Counter)
    for pattern,weights in rows:
        if any(key(p) not in cache for p in boards(pattern)): continue
        for name,b in summ(pattern,cache).items():
            for field,n in weights.items(): out[field][name]+=int(b)*n
    return dict(out)

def run(source,nodes,n,flag):
    def weight(row):
        p,w=row
        return (-w.get(flag,0),-sum(w.values()),key(' '.join(p)))
    rows=sorted(json.load(open(source+'-options.json')),key=weight)
    if flag!='all': rows=[row for row in rows if flag in row[1]]
    if n>0: rows=rows[:n]
    stable={}
    for pattern,weights in rows:
        for b in boards(pattern): stable[key(b)]=b
    path=Path('eval-'+str(nodes)+'.jsonl')
    cache={k:v for k,v in map(json.loads,path.read_text().splitlines())} if path.exists() else {}
    todo={k:b for k,b in stable.items() if k not in cache}
    print(source,nodes,flag,'patterns',len(rows),'positions',len(stable),'missing',len(todo),flush=True)
    if todo:
        t=time.time()
        with chess.engine.SimpleEngine.popen_uci(os.environ['OCC_ENGINE'],timeout=120) as engine, path.open('a') as f:
            engine.configure(dict(Threads=1,Hash=16))
            print(engine.id['name'],flush=True)
            for i,(k,b) in enumerate(todo.items()):
                q=engine_score(engine,b,nodes)
                cache[k]=q
                print(json.dumps((k,q)),file=f,flush=True)
                if (i+1)%100==0:
                    print(i+1,'positions',round(time.time()-t),'wall s',flush=True)
    out=summary(rows,cache)
    ds=[cache[k]['depth'] for k in stable if cache[k]['depth']>0]
    ag=dict(source=source,nodes=nodes,mode=flag,patterns=len(rows),positions=len(stable),median_depth=statistics.median(ds),metrics=out)
    file=f'{source}-{flag}-{n}-{nodes}.json'
    with open(file,'w') as f: json.dump(ag,f,indent=2,sort_keys=True)
    print(file, json.dumps(ag),flush=True)
if __name__=='__main__':
    run(sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4])
