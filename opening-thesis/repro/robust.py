"""Sensitivity to a larger engine search and a winning-chance screen."""
from readiness import *
from certify import headroom
NODES=160000
def verify_merit(needed,eng):
    cp={};win={}
    for line,actions in needed.items():
        key=' '.join(line)
        cp[key]={};win[key]={}
        for a in sorted(actions):
            diff,root,pv,response=evaluation(board(line),a,NODES,eng)
            cp[key][a]=max(0,diff)
            win[key][a]=int(headroom(root,root-diff,pv[0]==a)>=.1)
    return cp,win
def run():
    items=catalog();probs=get_cache()
    groups=[unique_positions(load_predictions(t),items) for t in ('jan','mar')]
    with Engine() as engine:cp,win=verify_merit(candidate_labels(probs,groups[0]+groups[1]),engine)
    results={}
    reference=json.load(open('cost-40000.json'))
    for name,table,threshold in [('cp45',cp,45),('winningChance',win,0)]:
        a,b=[label(probs,g,table,threshold) for g in groups]
        ref=label(probs,groups[1],reference)
        same=sum(row['y_ok']==old['y_ok'] for row,old in zip(b,ref))
        states=sum(row['state']==old['state'] for row,old in zip(b,ref))
        results[name]=dict(test=test(a,b),bands=bands(b),same_merit=same,same_state=states)
        print(name,'labels',same,'state',states,results[name]['test']['ok'])
    with open('robust.json','w') as f:json.dump(results,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
