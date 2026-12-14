"""Does sampling an earlier response account for the increment from multiple encounters?"""
from residual import *
from scipy.optimize import minimize_scalar
from history_depth import summarize_quality

def histories(ds,group,items,probs):
    for (person,c,o,r),z in zip(unique_positions(ds,items),group,strict=True):
        x=o['exact'];y=o['target'][0][1];line=r['line']
        mass=human_at(probs,line,o['rating']).get(y,.00005)
        match=[int(y==a) for a in reversed(x)]
        valid=[int(evaluation(board(line),a,40000)[0]<=45) for a in reversed(x)]
        assert sum(valid)==z['ncorrect']
        z.update(matches=match,valid=valid,p_actual=mass)

def weighted(seq,rho):
    if not seq:return 0.
    basis=[rho**age for age in range(len(seq))]
    return sum(w*x for w,x in zip(basis,seq))/sum(basis)

def estimate(a,kind):
    known=[z for z in a if z['nx']]
    natural=np.array([z['p_actual'] for z in known])
    def rate(rho):
        observed=np.array([weighted(z['matches'],rho) for z in known])
        def objective(r):return -np.sum(np.log(np.clip((1-r)*natural+r*observed,.0000001,1.)))
        result=minimize_scalar(objective,bounds=(0.,.99999),method='bounded')
        return float(result.x),float(result.fun)
    if kind=='last':rho=0.
    elif kind=='equal':rho=1.
    else:
        fit=minimize_scalar(lambda d:rate(d)[1],bounds=(0.,1.),method='bounded')
        rho=float(fit.x)
    return dict(rate=rate(rho)[0],discount=rho)

def compare(a,b):
    y=np.array([z['y_ok'] for z in a]);truth=np.array([z['y_ok'] for z in b])
    base=fit(features(a),y,features(b))
    report={};last=None
    for mode in ('last','equal','estimated'):
        parameter=estimate(a,mode)
        weight=parameter['rate'];rho=parameter['discount']
        pred=np.array([((1-weight)*guess+weight*weighted(z['valid'],rho)) if z['nx'] else guess for guess,z in zip(base,b)])
        loss=(truth-pred)**2
        if last is None:last=loss
        report[mode]=dict(**parameter,brier=float(np.mean(loss)),gain_vs_last=float(np.mean(last-loss)),interval=bootstrap(b,last-loss))
    report['full_quality_model']=summarize_quality(a,b)['brier_all']
    return report

def narrow(data,items):
    result={}
    for label,cond in [('at_least_two_all_M',lambda o,r:len(o['exact'])>=2 and all(m==r['m'] for m in o['exact'])),
                       ('one_M_only',lambda o,r:o['exact']==[r['m']]),
                       ('mixed_latest_M',lambda o,r:len(o['exact'])>=2 and o['exact'][-1]==r['m'] and any(m!=r['m'] for m in o['exact']))]:
        choices=selected(data,items,condition=cond)
        result[label]=summary(choices)
    return result
def run():
    items=catalog();probs=get_cache();jan=load_predictions('jan')
    report={}
    report['jan']=dict(narrow=narrow(jan,items))
    for tag in ('mar','may'):
        ds=load_predictions(tag);a,b=prepare(items,probs,jan,ds)
        histories(jan,a,items,probs);histories(ds,b,items,probs)
        report[tag]=dict(narrow=narrow(ds,items),comparison=compare(a,b))
        print(tag,report[tag]['comparison'],flush=True)
    with open('repeated.json','w') as f:json.dump(report,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
