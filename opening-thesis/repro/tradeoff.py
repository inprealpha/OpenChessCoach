"""How often does a pedagogically attractive reciprocal card displace a more relevant one?"""
from coverage import *
from readiness import bootstrap
from language import COPY

def run():
    selection=json.load(open('selection.json'))
    options,keys=options_from_set(cases(selection),json.load(open('public-counts.json')))
    common={k:v['accepted'] for k,v in json.load(open('common.json')).items()}
    rows=available('may');co=sample(rows,'may')
    for row in rows:row[-1]=row[-1][:11]
    moves=histories(rows,co,keys)
    people=[];policies=defaultdict(list);supply=Counter();direct=defaultdict(Counter)
    for (p,c),(prior,later) in co.items():
        past=observations(moves,prior)
        opts=[t for t in matched(past,c,options) if 'optional' in t[2]]
        if not opts:continue
        people.append(dict(pid=p))
        future=observations(moves,later)
        supply['multiple']+=int(len(opts)>1)
        supply['bothKinds']+=int(len({e['type'] for s,e,mm in opts})>1)
        supply['direct']+=int(opts[0][0][0]==1)
        def prior_kind(e):
            hist=past.get(e['xm'],())
            if not hist or hist[-1][1]!=e['m']:return None
            if len(hist)==1:return 'one_M_only'
            return 'at_least_two_all_M' if all(m==e['m'] for _,m,p in hist) else 'mixed_latest_M'
        chosen_by_kind={}
        for score,e,modes in opts:
            kind=prior_kind(e)
            if kind is not None:chosen_by_kind.setdefault(kind,e)
        for kind,e in chosen_by_kind.items():
            direct[kind].update(n=1)
            direct[kind].update(results(e,future))
        def pick(criterion):
            def order(t):
                s,e,mm=t
                g=past[e['gm']]
                last=max(j for j,m,_ in g if m==e['m'])
                return (s[0],criterion(s,e,last),s)
            return max(opts,key=order)
        choices=dict(tested=opts[0],persistent=pick(lambda s,e,j:prior_kind(e)=='at_least_two_all_M'),byCount=pick(lambda s,e,j:s[2]),byRecency=pick(lambda s,e,j:j),
                     reciprocal=pick(lambda s,e,j:e['type']=='two'),shared=pick(lambda s,e,j:common.get(e['name'],False)))
        for name,(score,e,mm) in choices.items():
            assert score[0]==opts[0][0][0]
            stats=results(e,future)
            stats.update(switched=int(e!=opts[0][1]),twoWay=int(e['type']=='two'),
                         shared=int(common.get(e['name'],False)))
            policies[name].append(stats)
    tables={}
    for name,rows in policies.items():
        total=Counter()
        for r in rows:total.update(r)
        total['n']=len(rows)
        tables[name]=dict(counts=dict(total),gains={})
        for key in ('either_1','changed_1','either_10','changed_10','habitPlayed'):
            delta=[r[key]-b[key] for r,b in zip(rows,policies['tested'],strict=True)]
            tables[name]['gains'][key]=dict(delta=sum(delta)/len(rows),interval=bootstrap(people,delta))
        print(name,*[total[k] for k in ('n','switched','twoWay','shared','either_1','changed_1','either_10','changed_10','habitPlayed')],flush=True)
    expected=json.load(open('coverage.json'))['reports']['may-15']['results']['optional-either']
    for k,v in expected.items():
        if k not in ('white','black','persons'):assert tables['tested']['counts'][k]==v
    print('supply',dict(supply))
    with open('tradeoff.json','w') as f:json.dump(dict(supply=dict(supply),directByHistory=direct,policies=tables),f,indent=2,allow_nan=False)
if __name__=='__main__':run()
