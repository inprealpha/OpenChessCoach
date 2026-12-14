"""Occurrence, direct evidence, and confidence intervals. The player is the unit of resampling."""
from study import *
from human import get_cache,enrich
import numpy as np
def measures(o,r):
    d=metrics(o,r);a=o['control']; b=o['target']
    m=r['m']
    expected=[j for j,mv,reply in a if mv==m]
    for k in (1,5,10):
        d[f'either{k}']=int(any(x[0]<=k for x in a+b))
        d[f'use{k}']=int(any(x[0]<=k for x in b) or any(j<=k for j in expected))
    d['both']=int(bool(a and b)); d['control_first']=int(bool(a) and a[0][1]==m)
    return d
def overall(records):
    result=Counter()
    for pid,c,o,r in records:result.update(measures(o,r))
    return dict(n=len(records),persons=len({p for p,c,o,r in records}),**result)
def select(records,items,rule):
    if rule=='direct':return selected(records,items,condition=lambda o,r:o['exact'] and o['exact'][-1]==r['m'])
    if rule=='familiar':return selected(records,items,condition=lambda o,r:o['anchor_n']>=2 and not o['exact'])
    if rule=='two':return selected(records,items,condition=lambda o,r:o['anchor_n']>=2)
    if rule=='fresh':return selected(records,items,condition=lambda o,r:not o['exact'])
    if rule=='skip':
        choice=select(records,items,'direct')
        pcs={(p,c) for p,c,o,r in choice}
        return choice+[x for x in select(records,items,'familiar') if x[:2] not in pcs]
    return selected(records,items,rule)
def difference(a,b,metric,n=4000):
    va={(p,c):measures(o,r)[metric] for p,c,o,r in a}
    vb={(p,c):measures(o,r)[metric] for p,c,o,r in b}
    assert va.keys()==vb.keys()
    grouped=defaultdict(list)
    for pc in va:grouped[pc[0]].append(va[pc]-vb[pc])
    values=np.array([sum(v) for v in grouped.values()])
    count=np.array([len(v) for v in grouped.values()])
    rng=np.random.default_rng(31817)
    choices=rng.integers(0,len(grouped),size=(n,len(grouped)))
    draws=values[choices].sum(axis=1)/count[choices].sum(axis=1)
    return [float(values.sum()/count.sum()),*[float(t) for t in np.percentile(draws,[2.5,97.5])]]
def analyze(items,probs,tag,train,slow,data):
    rows=enrich(probs,data,items)
    methods=RULES+['maia','maia_adjusted','direct','familiar','fresh','skip','two']
    selections={k:select(data,items,k) for k in methods}
    result={k:overall(v) for k,v in selections.items()}
    s=selections['personal']
    result['comparisons']={rule:{metric:difference(s,selections[rule],metric) for metric in ['plays','ten']} for rule in ['swing','exposure','latest mistake','plain','maia']}
    for label,condition in [('prior_M',lambda o,r:o['exact'] and o['exact'][-1]==r['m']),('prior_diff',lambda o,r:o['exact'] and o['exact'][-1]!=r['m']),('novel',lambda o,r:not o['exact'])]:
        result[label]=overall([(p,c,o,r) for p,c,o,r in s if condition(o,r)])
    print(tag,train,slow)
    print('policy n people either1 either5 either10 target1 target10 anchor10 both M reply switches')
    for rule in methods+['prior_M','prior_diff','novel']:
        z=result[rule]
        print(rule,*[z.get(k,0) for k in ('n','persons','either1','either5','either10','first','ten','anchor','both','plays','replies','first_play')])
    print('catch diff', {r: [round(x*100,2) for x in v['plays']] for r,v in result['comparisons'].items()})
    return result
def main():
    items=catalog();probs=get_cache();report={}
    for tag in ('jan','mar'):
        rows=None
        for train,slow in [(15,False),(10,False),(25,False),(15,True)]:
            if '--quick' in sys.argv and (train!=15 or slow):continue
            try:data=load_predictions(tag,train,slow)
            except FileNotFoundError:
                if rows is None:rows=available(tag)
                data=score(rows,sample(rows,tag,train,slow),items)
                save(tag,train,slow,data)
            report[f"{tag}-{train}{'-slow' if slow else ''}"]=analyze(items,probs,tag,train,slow,data)
    with open('performance.json','w') as f:json.dump(report,f,indent=1)
if __name__=='__main__':main()
