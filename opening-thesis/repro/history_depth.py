"""Evidence available from all previous visits compared with just the latest answer."""
from residual import *

def evidence_group(z):
    n=z['nx'];k=z['ncorrect']
    latest=z['state']=='adjusted'
    if n==0:return 'new'
    if n==1:return 'one_viable' if latest else 'one_weak'
    if k==n:return 'all_viable'
    if k==0:return 'all_weak'
    return 'mixed_latest_viable' if latest else 'mixed_latest_weak'

def describe_history(records):
    buckets=defaultdict(list)
    for z in records:buckets[evidence_group(z)].append(z)
    return {k:summarize(v) for k,v in buckets.items()}

def summarize_quality(a,b):
    def more(rows):
        simple=history_feature(rows,'previous_quality')
        def extra(z):
            n=z['nx'];k=z['ncorrect']
            prev=k-int(z['state']=='adjusted')
            return [math.log1p(n),int(n>=2),prev/(n-1) if n>=2 else 0.]
        return np.column_stack([simple,np.array([extra(z) for z in rows])])
    target=np.array([z['y_ok'] for z in a]);actual=np.array([z['y_ok'] for z in b])
    baseline=fit(history_feature(a,'previous_quality'),target,history_feature(b,'previous_quality'))
    full=fit(more(a),target,more(b))
    delta=(actual-baseline)**2-(actual-full)**2
    return dict(brier_latest=float(np.mean((actual-baseline)**2)),brier_all=float(np.mean((actual-full)**2)),
             gain=float(np.mean(delta)),interval=bootstrap(b,delta))

def run():
    items=catalog();probs=get_cache();jan=load_predictions('jan')
    report={}
    for tag in ('mar','may'):
        data=load_predictions(tag)
        a,b=prepare(items,probs,jan,data)
        report[tag]=dict(buckets=describe_history(b),comparison=summarize_quality(a,b))
        print(tag,report[tag]['comparison'])
        print({k:(z['merit'],z['n']) for k,z in report[tag]['buckets'].items()})
    with open('history-depth.json','w') as f:json.dump(report,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
