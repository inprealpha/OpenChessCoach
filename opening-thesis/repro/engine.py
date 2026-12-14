"""Stockfish screen. The search cache is keyed by the full position and node budget. Fresh game each position."""
import json,os,time,sys,functools,itertools,chess,chess.engine
from pathlib import Path
FILE=Path('fish.jsonl')
cache={}
if FILE.exists():
    with FILE.open('rt') as f:
        for line in f:
            key,v=json.loads(line)
            cache[tuple(key)]=v
def key(b,nodes):
    return b.fen(),nodes
def look(b,nodes):
    return cache.get(key(b,nodes))
class Engine:
    def __enter__(self):
        self.sf=chess.engine.SimpleEngine.popen_uci(os.environ['OCC_SF'],timeout=120)
        self.sf.configure({'Threads':1,'Hash':8})
        self.f=FILE.open('at')
        self.t0=time.time()
        self.calls=0
        return self
    def __exit__(self,*a):
        self.sf.quit()
        self.f.close()
        print('SF calls',self.calls,'elapsed',round(time.time()-self.t0,2),flush=True)
    def analyse(self,b,nodes):
        k=key(b,nodes)
        if k in cache:return cache[k]
        # Always start from the FEN. Do not let earlier analysis seed later searches.
        data=self.sf.analyse(b.copy(stack=False),chess.engine.Limit(nodes=nodes),game=object())
        ret=(data['score'].relative.score(mate_score=10000),[m.uci() for m in data.get('pv',[])[:9]],data['depth'])
        self.calls+=1
        if self.calls%300==0: print('  ',self.calls,round(time.time()-self.t0,1),'s',flush=True)
        print(json.dumps([k,ret],separators=(',',':')),file=self.f,flush=True)
        cache[k]=ret
        return ret
def after(b,m):
    b=b.copy(stack=False)
    b.push_uci(m)
    return b
def evaluation(b,m,nodes,engine=None):
    run=engine.analyse if engine is not None else look
    root=run(b,nodes)
    if root is None:return
    if root[1] and root[1][0]==m:
        return (0,root[0],root[1],root[1][1:])
    reply=run(after(b,m),nodes)
    if reply is None:return
    return (root[0]+reply[0],root[0],root[1],reply[1])
