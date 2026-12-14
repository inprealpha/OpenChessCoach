"""Depth-controlled independent recheck for claims in a human-curated shortlist."""
from cross import *
from pathlib import Path
import math
DEPTH_CACHE=Path('depth-check.jsonl')
verified={}
if DEPTH_CACHE.exists():
    for row in DEPTH_CACHE.read_text().splitlines():
        k,v=json.loads(row);verified[tuple(k)]=v
class Depth:
    def __init__(self,depth,run=False):
        self.depth=depth;self.run=run;self.calls=0
    def __enter__(self):
        if self.run:
            self.sf=chess.engine.SimpleEngine.popen_uci(os.environ['OCC_SF'],timeout=120)
            self.sf.configure({'Threads':1,'Hash':16})
            self.f=DEPTH_CACHE.open('at')
            self.start=time.monotonic()
        return self
    def __exit__(self,*a):
        if self.run:
            self.sf.quit();self.f.close(); print('depth',self.depth,'calls',self.calls,'seconds',round(time.monotonic()-self.start,2))
    def analyse(self,b,nodes=None):
        k=b.fen(),self.depth
        if k in verified:return verified[k]
        if not self.run:return None
        data=self.sf.analyse(b.copy(stack=False),chess.engine.Limit(depth=self.depth),game=object())
        value=[data['score'].relative.score(mate_score=10000),[m.uci() for m in data['pv'][:10]],data['depth'],data['nodes']]
        assert value[2]==self.depth
        self.calls+=1
        print(json.dumps([k,value],separators=(',',':')),file=self.f,flush=True)
        verified[k]=value
        return value
def chances(cp):
    return math.tanh(max(-1000,min(1000,cp))*.00368208/2)
def headroom(best,after_move,top=False):
    if top:return 0.
    return max(0,chances(best)-chances(after_move))
def freeze(item,eng):
    # Explicit root and child searches including the supported alternate even if it is the top choice.
    b=board(item['stem']);g=board(item['good']);x=board(item['bad'])
    m=item['mm'];p=item['pp'];a=item['aa']
    positions={'parent':b, 'usual':g,'changed':x,'afterUsual':after(g,m),'afterHabit':after(x,m),
               'afterAdjustment':after(x,a),'afterCounter':after(after(x,m),p)}
    data={k:eng.analyse(pos) for k,pos in positions.items()}
    if not all(data.values()):return None
    costs={}
    def record(key,root,branch,chosen):
        cp,pv,_,_=data[root]
        after_cp=-data[branch][0]
        top=pv[0]==chosen
        costs[key]=dict(gap=cp-after_cp,top=top,loss=round(headroom(cp,after_cp,top),5))
    record('usual','usual','afterUsual',m);record('changed','changed','afterHabit',m)
    record('adjustment','changed','afterAdjustment',a);record('counter','afterHabit','afterCounter',p)
    record('openingA','parent','usual',uci(item['stem'],item['g']));record('openingB','parent','changed',uci(item['stem'],item['x']))
    costs['allPassed']=(costs['usual']['loss']<.09 and costs['adjustment']['loss']<.09 and costs['counter']['loss']<.05 and
                        costs['changed']['loss']>.10 and min(-data[k][0] for k in ('afterUsual','afterAdjustment'))>-120)
    return positions,data,costs
PAIR_IDS=['78-80','4-64','1-21','31-86','49-232','103-334','244-293','4-65','5-64','30-86','53-55','98-114']
SINGLE_IDS=['french-bishop','caro-bishop','e4-knight','sicilian-knight','queens-bishop','italian-black','black-fianchetto','sicilian-e5','caro-queen','centre-bishop','italian-scotch','sicilian-advance','centre-black','black-scotch','caro-third']
def candidates():
    pairs=reciprocal_choices(catalog()); singles=proposals()
    return {**{k:pairs[k] for k in PAIR_IDS},**{k:[singles[k]] for k in SINGLE_IDS}}
def check(depth,run,chosen):
    with Depth(depth,run) as d:
        for name,variants in candidates().items():
            if chosen and name not in chosen:continue
            for item in variants:
                res=freeze(item,d)
                if not res:
                    print('missing',name,item['m']);continue
                positions,data,costs=res
                print('PASS' if costs['allPassed'] else 'FLAG',name,item['m'],item['p'],*[costs[key]['gap'] for key in ('usual','changed','adjustment','counter','openingA','openingB')],
                    data['afterHabit'][1][0],data['changed'][1][0],flush=True)
if __name__=='__main__':
    check(int(os.getenv('DEPTH',22)),'--run' in sys.argv,set(os.getenv('PROVE','').split()))
