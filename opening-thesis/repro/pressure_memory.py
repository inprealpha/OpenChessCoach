"""At one exact X, can a persistent immediate problem hide under a different move?"""
from readiness import *
from engine import after
from functools import lru_cache
def classify(r,a,eng=None):
    if not a:return 'unseen'
    if a==r['m']:return 'habit'
    b=board(r['line']); e=evaluation(b,a,40000,eng)
    if e is None:return 'unrated'
    if e[0]<=45:return 'works'
    if e[0]<65 or e[1]-e[0]>20:return 'other'
    p=r['answer'][0]
    sig=pressure(b,a,p)
    if not sig or sig[0]!=r['signature'][0] or sig[2:]!=r['signature'][2:]:return 'other'
    # For direct captures allow a different piece to move, but the same attacker and victim are required.
    if sig[0]=='attack' and sig[1]!=r['signature'][1]:return 'other'
    verdict=evaluation(after(b,a),p,40000,eng)
    if verdict is None:return 'unrated'
    return 'same_reply' if verdict[0]<=25 else 'other'
def analyze(data,items,eng):
    seen=unique_positions(data,items)
    prior_counts=defaultdict(Counter)
    for p,c,o,r in seen:
        prior=classify(r,o['exact'][-1] if o['exact'] else None,eng)
        observed=classify(r,o['target'][0][1],eng)
        prior_counts[prior].update(n=1)
        prior_counts[prior][observed]+=1
        if prior in ('habit','same_reply') and observed in ('habit','same_reply'):
            prior_counts[prior]['recurred']+=1
            prior_counts[prior]['changed_move']+=int(o['exact'][-1]!=o['target'][0][1])
    outcomes=defaultdict(Counter)
    for p,c,opts in data:
        for o in opts:
            r=items[o['index']]
            o['prior']=classify(r,o['exact'][-1] if o['exact'] else None,eng)
        for name,states in [('habit',('habit',)),('same_reply',('same_reply',)),('both',('habit','same_reply')),('all_weak',('habit','same_reply','other'))]:
            available=[o for o in opts if o['prior'] in states]
            if not available:continue
            o=max(available,key=lambda z:(z['exposure'],z['personal']))
            r=items[o['index']]; z=outcomes[name]
            z.update(n=1,exposed=int(bool(o['target'])),either=int(bool(o['target'] or o['control'])))
            later=[(j,a,counter,classify(r,a,eng)) for j,a,counter in o['target']]
            bad=[x for x in later if x[3] in ('habit','same_reply')]
            z.update(problem=int(bool(bad)),habit=int(any(x[3]=='habit' for x in later)),punished=int(any(x[2]==r['answer'][0] for x in bad)),
                     otherOnly=int(bool(bad) and all(x[3]!='habit' for x in bad)),
                     first_issue=int(bool(later) and later[0][3] in ('habit','same_reply')),
                     any_weak=int(any(x[3] in ('habit','same_reply','other') for x in later)))
    return dict(encounters=dict(prior_counts),selection=dict(outcomes))
def run():
    items=catalog();results={}
    with Engine() as eng:
        for tag in ('jan','mar'):
            data=load_predictions(tag)
            result=analyze(data,items,eng)
            results[tag]=result;print(tag,result,flush=True)
    with open('pressure-memory.json','w') as f:json.dump(results,f,indent=2)
if __name__=='__main__':run()
