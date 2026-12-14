"""An additional forward test with the January catalogue and estimates fixed."""
from memory import *
from study import score,available,sample,save
def run():
    items=catalog();probs=get_cache()
    try:data=load_predictions('may')
    except FileNotFoundError:
        rows=available('may')
        co=sample(rows,'may')
        data=score(rows,co,items)
        save('may',15,False,data)
    jan=load_predictions('jan')
    groups=[unique_positions(t,items) for t in (jan,data)]
    needed=candidate_labels(probs,groups[0]+groups[1])
    print('graded positions',len(needed),'choices',sum(len(v) for v in needed.values()))
    costs={}
    with Engine() as engine:
        for line,moves in needed.items():
            costs[' '.join(line)]={m:max(0,evaluation(board(line),m,40000,engine)[0]) for m in sorted(moves)}
        costs=needed_hist([jan,data],items,costs,engine)
    a,b=[augment(ds,items,costs,probs) for ds in (jan,data)]
    anew,bnew=([r for r in ds if r['state']=='unseen'] for ds in (a,b))
    enrich(probs,data,items)
    result=dict(bands=bands(b),calibrated=test(a,b),changed=table(b),
        comparison=compare(a,b,['maia_rating','previous_action','previous_quality','previous_both','simple_merit']),
        transfer=compare(anew,bnew,['maia_rating','similar','same_move','any']),
        selected={k:summary(selected(data,items,k)) for k in RULES+['maia','maia_adjusted']})
    print('May',result['comparison'],result['bands']['0-10000'],flush=True)
    with open('forward.json','w') as f:json.dump(result,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
