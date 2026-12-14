"""Disentangle exact response memory, changing moves, and analogue transfer."""
from readiness import *
from engine import Engine,evaluation
from pathlib import Path
def needed_hist(all_data,items,costs,eng=None):
    unknown=set()
    for data in all_data:
        for p,c,opts in data:
            for o in opts:
                if not o['exact']:continue
                line=items[o['index']]['line'];a=o['exact'][-1];key=' '.join(line)
                if a in costs.get(key,{}):continue
                result=evaluation(board(line),a,40000,eng)
                if result:costs.setdefault(key,{})[a]=max(0,result[0])
                else:unknown.add((line,a))
    print('ungraded historical decisions',len(unknown),flush=True)
    return costs
def similar(r,q):
    if r['m']!=q['m']:return False
    u=r['signature'];v=q['signature']
    if u[0]!=v[0] or u[3]!=v[3]:return False
    if u[0]=='capture' and r['answer'][0][2:4]!=q['answer'][0][2:4]:return False
    return True
def augment(data,items,costs,probs):
    group=unique_positions(data,items)
    labels=label(probs,group,costs)
    opts_by_pc={(p,c):os for p,c,os in data}
    for (p,c,o,r),z in zip(group,labels):
        previous=defaultdict(dict)
        for other in opts_by_pc[p,c]:
            if not other['exact']:continue
            q=items[other['index']]
            if identity(q['line'])==identity(r['line']):continue
            key=' '.join(q['line'])
            a=other['exact'][-1]
            merit=costs.get(key,{}).get(a)
            if merit is None:continue
            for kind,flag in [('any',True),('same_move',q['m']==r['m']),('similar',similar(r,q))]:
                if flag:previous[kind][identity(q['line'])]=int(merit<=45)
        for item in ('any','same_move','similar'):
            values=list(previous[item].values())
            z[item]=None if not values else sum(values)/len(values)
    return labels
def history_feature(group,kind):
    def flags(z):
        state=z['state']
        if kind=='previous_action':return [int(state=='repeated'),int(state in ('adjusted','other'))]
        if kind=='previous_quality':return [int(state=='adjusted'),int(state in ('repeated','other'))]
        if kind=='previous_both':return [int(state==s) for s in ('repeated','adjusted','other')]
        if kind=='simple_merit':return [int(state=='adjusted'),int(state in ('repeated','other'))]
        if kind=='maia_rating':return []
        value=z[kind]
        return [int(value is not None),value if value is not None else 0.]
    control=features(group,False,False) if kind!='simple_merit' else np.ones((len(group),1))
    return np.column_stack((control,np.array([flags(z) for z in group],float)))
def compare(a,b,kinds):
    target_train=np.array([z['y_ok'] for z in a])
    target_test=np.array([z['y_ok'] for z in b])
    result={};losses={}
    for k in kinds:
        pred=fit(history_feature(a,k),target_train,history_feature(b,k))
        losses[k]=(pred-target_test)**2
        extra=dict(brier=float(np.mean(losses[k])))
        if 'maia_rating' in losses and k!='maia_rating':
            delta=losses['maia_rating']-losses[k]
            extra.update(gain=float(np.mean(delta)),interval=bootstrap(b,delta))
        if 'previous_action' in losses and k=='previous_quality':
            delta=losses['previous_action']-losses[k]
            extra.update(gain_vs_action=float(np.mean(delta)),interval_vs_action=bootstrap(b,delta))
        result[k]=extra
    return result
def table(data):
    return {key:summarize([z for z in data if z['state']==key and not z['same']]) for key in ('repeated','other','adjusted')}
def related(group):
    return {key:{state:summarize([z for z in group if ('unknown' if z[key] is None else 'all_solid' if z[key]==1 else 'some_weak')==state])
        for state in ('unknown','all_solid','some_weak')} for key in ('similar','same_move','any')}
def run():
    items=catalog();probs=get_cache();datasets=[load_predictions(t) for t in ('jan','mar')]
    costs=json.load(open('cost-40000.json'))
    if '--build' in sys.argv:
        with Engine() as eng:costs=needed_hist(datasets,items,costs,eng)
    else:costs=needed_hist(datasets,items,costs)
    a,b=[augment(ds,items,costs,probs) for ds in datasets]
    a_new,b_new=([z for z in ds if z['state']=='unseen'] for ds in (a,b))
    results=dict(changed_jan=table(a),changed_mar=table(b),transfer_jan=related(a_new),transfer_mar=related(b_new),
        exact=compare(a,b,['maia_rating','previous_action','previous_quality','previous_both','simple_merit']),
        transfer=compare(a_new,b_new,['maia_rating','similar','same_move','any']))
    print(json.dumps(results,indent=2))
    if '--build' in sys.argv:
        with open('memory.json','w') as out:json.dump(results,out,allow_nan=False,indent=2)
if __name__=='__main__':run()
