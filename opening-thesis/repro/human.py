"""Human-frequency controls, independent of engine merit. Maia 3 snapshot, no fine-tuning."""
import subprocess,os,json,sys,time,statistics,math
from pathlib import Path
from collections import defaultdict
from study import *
ADAPTER=os.getenv('OCC_ADAPTER',str(Path(__file__).with_name('official.mjs')))
RATINGS=(1100,1300,1500,1700,1900,2100)
def rr(x):return min(RATINGS,key=lambda n:abs(n-x))
def history(line):
    return [uci(line[:i],san) for i,san in enumerate(line)]
def maia(requests):
    out=subprocess.run(['node',ADAPTER],input=json.dumps(requests),text=True,capture_output=True,check=False)
    if out.returncode:raise RuntimeError(out.stderr[:2000])
    return json.loads(out.stdout)
def process(lines):
    f=Path('human.gz')
    if f.exists():
        with gzip.open(f,'rt') as fp:results=json.load(fp)
    else:results={}
    pending=[]
    for elo in RATINGS:
        for moves in sorted(set(tuple(mv) for mv in lines)):
            key=str(elo)+' '+' '.join(moves)
            if key in results:continue
            pending.append((key,(moves,elo,elo)))
    t=time.monotonic()
    print('pending',len(pending),flush=True)
    for k in range(0,len(pending),850):
        chunk=pending[k:k+850]
        scores=maia([request for key,request in chunk])
        for (key,_),probs in zip(chunk,scores,strict=True):
            results[key]={m:round(p,8) for m,p in probs.items() if p>=.0001}
        print('done',min(k+850,len(pending)),round(time.monotonic()-t,1),flush=True)
        with gzip.open(f,'wt',compresslevel=1) as fp:json.dump(results,fp,separators=(',',':'))
    return results
def get_cache():
    with gzip.open('human.gz','rt') as f:return json.load(f)
def forecasts(probs,r,rating):
    hist=history(r['line'])
    def probability(pre,m):
        return probs[str(rr(rating))+' '+' '.join(pre)].get(m,.00005)
    return (probability(hist[:-1],hist[-1]),probability(hist,r['m']),probability(hist+[r['m']],r['answer'][0]))
def enrich(probs,data,items):
    for pid,c,opts in data:
        for o in opts:
            r=items[o['index']]
            s,q,w=forecasts(probs,r,o['rating'])
            adjusted=q*o['ratio']/(1-q+q*o['ratio'])
            prior=(o['exact'].count(r['m'])+3*adjusted)/(len(o['exact'])+3)
            o.update(maia_s=s,maia_m=q,maia_p=w,maia=o['n']*s*q*w,maia_adjusted=o['n']*s*prior*w)
    return data
if __name__=='__main__':
    items=catalog()
    if '--build' in sys.argv:
        h=[]
        for r in items:
            seq=history(r['line']);h.extend([seq[:-1],seq,seq+[r['m']]])
        from proofs import proposals
        for v in proposals().values():
            for side in ('good','bad'):
                seq=history(v[side]);h.extend([seq[:-1],seq,seq+[v['mm']]])
        process(h)
    else:
        probs=get_cache()
        for tag in sys.argv[1:]:
            data=enrich(probs,load_predictions(tag),items)
            for key in ('maia','maia_adjusted'):
                print(tag,key,summary(selected(data,items,key)))
