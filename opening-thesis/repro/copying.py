"""A memory-only explanation for playing a sound move on a previously seen board."""
from residual import *
from scipy.optimize import minimize_scalar

def history(group,ds,items,probs):
    for z,(_,_,o,r) in zip(group,unique_positions(ds,items),strict=True):
        last=o['exact'][-1] if o['exact'] else None
        q=human_at(probs,r['line'],o['rating']).get(last,0.)
        past=int(z['state']=='adjusted')
        z.update(q_prev=q,prev_ok=past,
                 other_ok=max(0.,min(1.,(z['p_ok']-q*past)/max(.00001,1-q))))

def learn_rate(group):
    known=[z for z in group if z['nx']]
    observed=np.array([z['same'] for z in known])
    natural=np.array([z['q_prev'] for z in known])
    def objective(r):
        q=np.clip(r+(1-r)*natural,.00001,.99999)
        return -np.sum(observed*np.log(q)+(1-observed)*np.log1p(-q))
    result=minimize_scalar(objective,bounds=(0.,.99999),method='bounded')
    return dict(trainKnown=len(known),repeated=int(observed.sum()),natural=float(natural.sum()),rate=float(result.x))

def inspect_holdout(a,b,rate):
    ty=np.array([z['y_ok'] for z in a]); truth=np.array([z['y_ok'] for z in b])
    known=np.array([z['nx']>0 for z in b])
    same=np.array([z['same'] for z in b]);prev=np.array([z['prev_ok'] for z in b])
    calibrated=fit(features(a),ty,features(b))
    learned=fit(history_feature(a,'previous_quality'),ty,history_feature(b,'previous_quality'))
    copied=calibrated.copy()
    copied[known]=(1-rate)*calibrated[known]+rate*prev[known]
    def tally(mask):
        rows=[z for z,k in zip(b,mask) if k]
        base=(truth-calibrated)**2; habit=(truth-copied)**2; model=(truth-learned)**2
        delta=(habit-model)[mask];other=(base-habit)[mask]
        return dict(n=int(mask.sum()),same=int(same[mask].sum()),players=len({r['pid'] for r in rows}),
             baseline=float(np.mean(base[mask])),copy=float(np.mean(habit[mask])),quality=float(np.mean(model[mask])),
             copyGain=float(np.mean(other)),copyGainInterval=bootstrap(rows,other),
             gainBeyondCopy=float(np.mean(delta)),interval=bootstrap(rows,delta))
    return dict(all=tally(np.ones(len(known),bool)),known=tally(known))

def switches(a,b):
    def subset(ds):return [z for z in ds if z['nx']>0 and not z['same']]
    train=subset(a);held=subset(b)
    def predictors(ds,add):
        return np.array([[1.,(z['rating']-1500)/300,logit(z['p_m']),logit(z['q_prev']),logit(z['other_ok'])]+([z['prev_ok']] if add else []) for z in ds])
    ty=np.array([z['y_ok'] for z in train]);truth=np.array([z['y_ok'] for z in held])
    base,plus=[fit(predictors(train,f),ty,predictors(held,f)) for f in (False,True)]
    delta=(base-truth)**2-(plus-truth)**2
    return dict(train=len(train),n=len(held),players=len({z['pid'] for z in held}),
        viable=int(truth.sum()),baseline=float(np.mean((base-truth)**2)),quality=float(np.mean((plus-truth)**2)),
        gain=float(np.mean(delta)),interval=bootstrap(held,delta))

def run():
    result={}
    items=catalog();probs=get_cache();train=load_predictions('jan')
    for tag in ('mar','may'):
        data=load_predictions(tag)
        a,b=prepare(items,probs,train,data)
        history(a,train,items,probs);history(b,data,items,probs)
        rate=learn_rate(a)
        if 'calibration' in result:assert result['calibration']==rate
        result['calibration']=rate
        result[tag]=inspect_holdout(a,b,rate['rate'])
        result[tag]['changed']=switches(a,b)
    print(json.dumps(result,indent=2))
    with open('copying.json','w') as f:json.dump(result,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
