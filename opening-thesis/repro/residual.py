"""Does this player's response merit help even on the same board and Maia bucket?
Peers contribute only historical choices, never outcome labels."""
from memory import *
def prepare(items,probs,train,data):
    groups=[unique_positions(ds,items) for ds in [train,data]]
    needed=candidate_labels(probs,groups[0]+groups[1])
    costs={}
    for line,moves in needed.items():
        costs[' '.join(line)]={}
        for m in sorted(moves):
            e=evaluation(board(line),m,40000)
            assert e is not None,'Ensure all 40k searches are available'
            costs[' '.join(line)][m]=max(0,e[0])
    needed_hist([train,data],items,costs)
    def full(group,options):
        # Every earlier opportunity in the sample, including those with no later visit to this board.
        peers=defaultdict(dict)
        for p,c,opts in options:
            for opt in opts:
                r=items[opt['index']]; x=opt['exact']
                if not x or x[-1]==r['m']:continue
                value=costs[' '.join(r['line'])][x[-1]]
                peers[r['i'],rr(opt['rating'])][p]=int(value<=45)
        labels=label(probs,group,costs)
        for (p,c,o,r),z in zip(group,labels):
            hist=o['exact'];recent=hist[-1] if hist else None
            maia=human_at(probs,r['line'],o['rating'])
            prior=peers[r['i'],rr(o['rating'])]
            peer=[v for person,v in prior.items() if person!=p]
            z.update(last=logit(maia.get(recent,.00005)) if hist else 0.,
                     recent_habit=hist.count(r['m'])/len(hist) if hist else 0.,peer_n=len(peer),
                     peer=sum(peer)/len(peer) if peer else 0.)
        return labels
    return [full(g,ds) for g,ds in zip(groups,[train,data])]
def enhanced(group,quality):
    common=features(group,False,True)
    def extra(z):
        return [int(z['nx']>0),int(z['state']=='repeated'),math.log1p(z['nx']),z['recent_habit'],z['last']]
    new=np.array([extra(z) for z in group],float)
    if quality:new=np.column_stack([new,[int(z['state']=='adjusted') for z in group]])
    return np.column_stack([common,new])
def score_residual(train,test):
    y=np.array([z['y_ok'] for z in train]);truth=np.array([z['y_ok'] for z in test])
    base=fit(enhanced(train,False),y,enhanced(test,False))
    x=enhanced(test,True); f=enhanced(train,True)
    weaker=x.copy();stronger=x.copy()
    weaker[:,-1]=0; stronger[:,-1]=1
    own,weak,good=np.split(fit(f,y,np.vstack([x,weaker,stronger])),3)
    peer=np.array([z['peer'] for z in test])
    prior=weak*(1-peer)+good*peer
    previous=np.array([z['state'] in ('adjusted','other') for z in test])
    comparable=previous&np.array([z['peer_n']>0 for z in test])
    def show(selected,reference):
        d=[z for z,t in zip(test,selected) if t]
        variation=((truth-reference)**2-(truth-own)**2)[selected]
        return dict(n=len(d),people=len({r['pid'] for r in d}),prior_good=sum(z['state']=='adjusted' for z in d),
                   brier_reference=float(np.mean((truth[selected]-reference[selected])**2)),
                   brier_own=float(np.mean((truth[selected]-own[selected])**2)),
                   gain=float(np.mean(variation)),interval=bootstrap(d,variation))
    return dict(full=show(np.ones(len(own),bool),base),previousNonHabit=show(previous,base),
              matchedPeer=show(comparable,prior),matchedPeerAtLeastFive=show(comparable&np.array([z['peer_n']>=5 for z in test]),prior))
def run():
    items=catalog();probs=get_cache();train=load_predictions('jan')
    result={}
    for tag in ('mar','may'):
        data=load_predictions(tag)
        a,b=prepare(items,probs,train,data)
        result[tag]=score_residual(a,b)
        print(tag,result[tag],flush=True)
    with open('residual.json','w') as out:json.dump(result,out,indent=2,allow_nan=False)
if __name__=='__main__':run()
