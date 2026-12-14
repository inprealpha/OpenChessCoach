"""Reconstruct or check compact, de-identified replay evidence with no raw moves.

Running this file without arguments requires Python's standard library only.
Use --build with the original de-identified game inputs and the events cache.
"""
from pathlib import Path
import gzip,json,sys
from random import Random
from math import floor
from replay import read_games,analyze,DAY
from narrow import summary

CACHE=Path('evidence.json.gz')
def build():
    from narrow import eligibility
    dev,test=read_games()
    narrow=eligibility()
    ids=list(range(1,len(dev+test)+1))
    Random(118).shuffle(ids)
    alias={gs[0]['who']:uid for gs,uid in zip(dev+test,ids)}
    for gs in dev+test:
        anchor=gs[4]['t']
        for g in gs:
            g['who']=alias[g['who']]
            g['t']=((g['t']-anchor)//DAY)*DAY
            keep=[]
            for row in g['rows']:
                if not row['first'] or not (row['mate'] or any(row['legal'])): continue
                row['ply']=len(keep)+1
                row.pop('previously_checked')
                row['loss']=max(b for b in (0,.05,.10,.20) if row['loss']>=b)
                keep.append(row)
            g['rows']=keep
    for x in narrow:
        x['who']=alias[x['who']]
        x['lag']=floor(x['lag'])
    data=dict(dev=dev,test=test,narrow=narrow)
    CACHE.write_bytes(gzip.compress(json.dumps(data,separators=(',',':'),sort_keys=True).encode(),mtime=0))

def review():
    v=json.loads(gzip.decompress(CACHE.read_bytes()))
    nr=v['narrow']
    n=dict(window=summary([x for x in nr if x['g']<=10]),
           day2=summary([x for x in nr if x['lag']>=2]),day7=summary([x for x in nr if x['lag']>=7]))
    assert n==json.loads(Path('narrow.json').read_text()),'narrow results changed'
    results={name:analyze(v['dev'],v['test'],limit) for name,limit in [('main',.1),('low',.05),('high',.2)]}
    assert json.loads(json.dumps(results))==json.loads(Path('replay.json').read_text()),'replay results changed'
    print('All replay results agree at 0.05, 0.10 and 0.20.')
    for k,g in results['main']['policies'].items():
        keys=('default','latest','rate','count','shrink')
        print(k,'games',dict((p,g[p]['metrics']['miss']) for p in keys))
    for horizon,records in n.items():
        print(horizon,'boards / learners / learners with >=2 games')
        for key in ('all','available','human','both300'):
            print(' ',key,*(records[key][j] for j in ('cases','people','two_games')))

if __name__=='__main__':
    if '--build' in sys.argv: build()
    review()
