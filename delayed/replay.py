"""Use shared test windows, participant-level resampling and fixed policies."""
from collections import Counter,defaultdict
from statistics import mean,median
from math import comb
from random import Random
import json

LABELS=('recapture','check','piece')
N=len(LABELS)
I=range(N)
DAY=86_400_000

def read_games():
    by=defaultdict(list)
    with open('events.jsonl') as src:
        for line in src:
            game=json.loads(line)
            by[game['who']].append(game)
    assert len(by)==48
    assert all([g['g'] for g in gs]==list(range(1,13)) for gs in by.values())
    dev=[gs for gs in by.values() if gs[0]['split']=='development']
    test=[gs for gs in by.values() if gs[0]['split']=='test']
    assert len(dev)==16 and len(test)==32
    return dev,test

def aggregate(gs,i,threshold=.10,one=False):
    rows=[(g['g'],x) for g in gs for x in g['rows'] if x['first' if one else 'fresh'] and x['legal'][i]]
    pos=[(g,x) for g,x in rows if x['direction'][i]==1]
    neg=[(g,x) for g,x in rows if x['direction'][i]==0]
    bad=lambda x:(not x['chosen'][i]) and x['loss']>=threshold
    missed=[g for g,x in pos if bad(x)]
    wrong=[g for g,x in neg if x['chosen'][i] and x['loss']>=threshold]
    yes=set(g for g,x in pos)
    no=set(g for g,x in neg)
    return dict(legal=len(rows),yes=len(pos),no=len(neg),both=bool(yes and no and len(yes|no)>1),
                trials=len(yes),misses=len(missed),games=len(set(missed)),reverse=len(wrong),
                first_error=bad(pos[0][1]) if pos else None,
                latest=next(((g,x['ply']) for g,x in reversed(pos) if bad(x)), (0,0)),
                first_game=pos[0][0]-5 if pos else None)

def fit(dev,threshold=.10):
    burden=[mean(aggregate(gs[:5],i,threshold)['games']/5 for gs in dev) for i in I]
    hit=[mean(aggregate(gs[5:10],i,threshold)['games']>0 for gs in dev) for i in I]
    order=sorted(I,key=lambda i:(-hit[i],LABELS[i]))
    return dict(burden=burden,hit=hit,order=order)

def rank(history,prior,threshold=.10):
    assert len(history) in [0,1,5]
    h=[aggregate(history,i,threshold,one=len(history)==1) for i in I]
    order=prior['order']
    default=order[0]
    result={'default':default}
    for policy,key in [('latest',lambda i:h[i]['latest']),
                       ('rate',lambda i:h[i]['misses']/max(h[i]['yes'],1)),
                       ('count',lambda i:h[i]['games']),
                       ('shrink',lambda i:(h[i]['games']+2*prior['burden'][i])/(len(history)+2))]:
        result[policy]=max(order,key=key) if max(x['games'] for x in h) else default
    return result,h

def summarize(chosen):
    any_count=lambda k:sum(bool(x[k]) for x in chosen)
    delays=[x['first_game'] for x in chosen if x['first_game'] is not None]
    return dict(n=len(chosen),legal=any_count('legal'),opp=any_count('yes'),
                repeat=sum(x['trials']>=2 for x in chosen),total=sum(x['yes'] for x in chosen),
                both=any_count('both'),firstmiss=any_count('first_error'),
                miss=any_count('misses'),twomiss=sum(x['games']>=2 for x in chosen),
                reverse=any_count('reverse'),delay=median(delays) if delays else None)

def pairdiff(out,ref):
    delta=[int(x['misses']>0)-int(y['misses']>0) for x,y in zip(out,ref,strict=True)]
    better,worse=delta.count(1),delta.count(-1)
    m=better+worse
    p=min(1,2*sum(comb(m,i) for i in range(min(better,worse)+1))/2**m)
    r=Random(1881)
    boots=sorted(sum(r.choices(delta,k=len(delta)))/len(delta) for _ in range(20000))
    return dict(gain=mean(delta),ci95=[boots[500],boots[19499]],win=better,loss=worse,p=p)

def mate(future):
    rows=[[e for g in gs for e in g['rows'] if e['fresh'] and e['mate']] for gs in future]
    return dict(n=len(rows),chance=sum(bool(r) for r in rows),chances=sum(map(len,rows)),
                persons_allowed=sum(any(e['allowed'] for e in r) for r in rows),
                allowed=sum(e['allowed'] for r in rows for e in r),
                punished=sum(e['punished'] for r in rows for e in r))

def analyze(dev,test,threshold=.1):
    prior=fit(dev,threshold)
    future=[gs[5:10] for gs in test]
    results=dict(prior=prior,mate=mate(future))
    tables=[[aggregate(gs,i,threshold) for i in I] for gs in future]
    results['fixed']={LABELS[i]:summarize([r[i] for r in tables]) for i in I}
    results['uniform_expected']={k:mean(v[k] for v in results['fixed'].values()) for k in ['opp','miss','firstmiss','both','reverse']}
    results['policies']={}
    for n in (0,1,5):
        outputs,history=zip(*(rank(gs[5-n:5],prior,threshold) for gs in test))
        default=[r[x['default']] for r,x in zip(tables,outputs)]
        group=dict(history_miss=sum(any(a['misses'] for a in h) for h in history),
                   history_repeat=sum(any(a['games']>=2 for a in h) for h in history))
        for policy in outputs[0]:
            choices=[x[policy] for x in outputs]
            matches=[r[c] for r,c in zip(tables,choices)]
            group[policy]=dict(target=Counter(LABELS[i] for i in choices),metrics=summarize(matches),paired=pairdiff(matches,default))
        for d in (0,2,7):
            delayed=[[g for g in gs[5:12] if g['t']-gs[4]['t']>=d*DAY] for gs in test]
            matches=[aggregate(f,x['shrink'],threshold) for f,x in zip(delayed,outputs)]
            group[f'day{d}']=dict(observed=sum(bool(gs) for gs in delayed),
                games=sum(map(len,delayed)),metrics=summarize(matches),mate=mate(delayed))
        if n>0:
            for key in ('latest','shrink'):
                candidates=[(r[x[key]],h[x[key]]) for r,x,h in zip(tables,outputs,history)]
                group[f'{key}_seen']=summarize([v for v,z in candidates if z['games']])
                group[f'{key}_repeated']=summarize([v for v,z in candidates if z['games']>=2])
        results['policies'][n]=group
    return results

if __name__=='__main__':
    dev,test=read_games()
    main=analyze(dev,test)
    print('Prior from development',main['prior'])
    print('Mate in one',main['mate'])
    print('Uniform expected',main['uniform_expected'])
    for k,v in main['fixed'].items(): print(k,v)
    for n,row in main['policies'].items():
        print('History',n,'games',row['history_miss'],'any miss',row['history_repeat'],'repeat')
        for k,x in row.items():
            if isinstance(x,int): continue
            print(' ',k,x)
    results={'main':main,'low':analyze(dev,test,.05),'high':analyze(dev,test,.20)}
    with open('replay.json','w') as out: json.dump(results,out,indent=2)
