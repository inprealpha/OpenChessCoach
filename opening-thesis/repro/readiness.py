"""An out-of-time test of whether observed discrimination adds to rating and human policy."""
from human import *
import numpy as np
from scipy.special import expit
from scipy.optimize import minimize
from engine import Engine,evaluation
def unique_positions(data,items,subset=None):
    # One challenge per exact position in a player's future, chosen solely by earlier likelihood.
    result=[]
    for p,c,opts in data:
        best={}
        for o in opts:
            r=items[o['index']]
            if subset is not None and not subset(o,r):continue
            k=identity(r['line'])
            if not k in best or policy_key(o,r,'personal')>policy_key(best[k][2],best[k][3],'personal'):
                best[k]=p,c,o,r
        for record in best.values():
            if record[2]['target']:result.append(record)
    return result
def human_at(probs,line,rating):
    return probs[str(rr(rating))+' '+' '.join(history(line))]
def candidate_labels(probs,group):
    # Scores do not learn from future actions. The latter are requested solely as outcome labels.
    needed=defaultdict(set)
    for p,c,o,r in group:
        line=r['line']
        needed[line].update([o['target'][0][1],r['m']]+o['exact'])
        policy=human_at(probs,line,o['rating'])
        acc=0
        for m,prob in policy.items():
            needed[line].add(m)
            acc+=prob
            if acc>.985:break
    return needed
def fill(needed,n=40000):
    obs={}
    with Engine() as eng:
        for line,moves in needed.items():
            obs[' '.join(line)]={}
            for m in sorted(moves):
                loss,*_=evaluation(board(line),m,n,eng)
                obs[' '.join(line)][m]=max(0,loss)
    with open(f'cost-{n}.json','w') as f:json.dump(obs,f,separators=(',',':'))
def label(probs,group,costs,limit=45):
    out=[]
    for p,c,o,r in group:
        line=r['line'];last=o['exact'][-1] if o['exact'] else None
        loss=costs[' '.join(line)]
        prob=human_at(probs,line,o['rating'])
        # The ungraded <1.5% tail is given its observed covered-mass proportion.
        covered=0.; viable_mass=0.
        for action,q in prob.items():
            covered+=q; viable_mass+=q*(loss[action]<=limit)
            if covered>.985:break
        mass=viable_mass/covered
        pm=prob.get(r['m'],.00005)
        a=o['target'][0][1]
        played=a==r['m']; viable=loss[a]<=limit
        state=('unseen' if last is None else 'repeated' if last==r['m'] else 'adjusted' if loss[last]<=limit else 'other')
        retained=bool(o['control']) and o['control'][0][1]==r['m']
        out.append(dict(pid=p,c=c,index=r['i'],rating=o['rating'],state=state,signature=r['signature'][0],covered=covered,
                        p_m=pm,p_ok=mass,y_m=int(played),y_ok=int(viable),y_retain=int(retained),both=int(bool(o['control'])),
                        rate=r['hits']/r['n'],n=o['n'],cnt=o['count'],nx=len(o['exact']),same=int(last==a),
                        ncorrect=sum(loss[t]<=limit for t in o['exact']),actual_cost=loss[a],first=o['target'][0][0]))
    return out
def summarize(group):
    if not group:return {'n':0}
    dual=[z for z in group if z['both']]
    return dict(n=len(group),people=len({z['pid'] for z in group}),
                rating=round(np.mean([z['rating'] for z in group])),expected_m=round(sum(z['p_m'] for z in group),1),
                played_m=sum(z['y_m'] for z in group),expected_merit=round(sum(z['p_ok'] for z in group),1),
                merit=sum(z['y_ok'] for z in group),same=sum(z['same'] for z in group),dual=len(dual),
                dual_success=sum(z['y_ok']*z['y_retain'] for z in dual))
def bands(group):
    res={}
    for lo,hi in ((0,10000),(0,1500),(1500,1800),(1800,10000)):
        subset=[z for z in group if lo<=z['rating']<hi]
        res[f'{lo}-{hi}']={state:summarize([z for z in subset if state=='all' or z['state']==state]) for state in ['all','repeated','adjusted','other','unseen']}
    return res
def logit(p):
    p=min(.9995,max(.0005,p)); return math.log(p/(1-p))
def features(group,personal=False,strict=False):
    rows=[]
    for z in group:
        values=[1,(z['rating']-1500)/300,logit(z['p_m']),logit(z['p_ok'])]
        if strict:
            values+=[logit(z['rate']),z['cnt']/z['n'],math.log1p(z['n'])]
        if personal:
            values+=[int(z['state']==state) for state in ('repeated','adjusted','other')]
        rows.append(values)
    return np.array(rows,dtype=float)
def fit(x,y,new):
    def fun(beta):
        pred=x@beta
        cost=np.sum(np.logaddexp(0.,pred)-y*pred)+.5*(beta[1:]@beta[1:])
        grad=x.T@(expit(pred)-y)+np.r_[0,beta[1:]]
        return cost,grad
    result=minimize(fun,np.zeros(x.shape[1]),method='BFGS',jac=True,tol=1.e-6)
    if np.max(np.abs(result.jac))>1e-4:raise RuntimeError(result.message)
    return expit(new@result.x)
def bootstrap(group,delta,reps=4000,seed=941):
    values=defaultdict(list)
    for z,v in zip(group,delta):values[z['pid']].append(v)
    counts=np.array([len(v) for v in values.values()])
    totals=np.array([sum(v) for v in values.values()])
    rng=np.random.default_rng(seed)
    picks=rng.integers(0,len(values),size=(reps,len(values)))
    draws=totals[picks].sum(axis=1)/counts[picks].sum(axis=1)
    return [float(v) for v in np.percentile(draws,[2.5,97.5])]
def test(train,held):
    res={}
    for strict in (False,True):
        for outcome in ('m','ok'):
            key=outcome+('_strict' if strict else '')
            tr=np.array([z['y_'+outcome] for z in train],float)
            actual=np.array([z['y_'+outcome] for z in held],float)
            raw=np.array([z['p_'+outcome] for z in held],float)
            base=fit(features(train,False,strict),tr,features(held,False,strict))
            plus=fit(features(train,True,strict),tr,features(held,True,strict))
            def score(pred):
                clipped=np.clip(pred,1e-6,1-1e-6)
                return dict(brier=float(np.mean((actual-pred)**2)),log_loss=float(np.mean(-actual*np.log(clipped)-(1-actual)*np.log(1-clipped))))
            delta=(actual-base)**2-(actual-plus)**2
            res[key]=dict(maia=score(raw),calibrated=score(base),with_past_response=score(plus),delta=float(np.mean(delta)),interval=bootstrap(held,delta))
    return res
def main():
    items=catalog()
    probs=get_cache()
    groups=[unique_positions(load_predictions(tag),items) for tag in ('jan','mar')]
    needed=candidate_labels(probs,groups[0]+groups[1])
    print('distinct exposures',list(map(len,groups)),'target lines',len(needed),'moves',sum(len(x) for x in needed.values()),flush=True)
    if '--build' in sys.argv:fill(needed)
    if '--count' in sys.argv:return
    costs=json.load(open('cost-40000.json'))
    report={}
    for limit in (45,30,60):
        a,b=[label(probs,g,costs,limit) for g in groups]
        tables=[bands(g) for g in (a,b)]
        comparison=test(a,b)
        print('merit cutoff',limit)
        if limit==45:
            for tag,table in zip(('jan','mar'),tables):
                for bucket,data in table.items():
                    for k,v in data.items():
                        print(tag,bucket,k,v)
        print(comparison)
        report[limit]=dict(jan=tables[0],mar=tables[1],test=comparison)
    with open('readiness.json','w') as f:json.dump(report,f,indent=2,allow_nan=False)
if __name__=='__main__':main()
