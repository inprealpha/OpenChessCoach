"""How often does the geometry recur outside the exact issue?
Counting a factual cue separately from a claim that the move would still be inferior."""
from study import *
from engine import Engine,evaluation
from pathlib import Path
def find(tag,items,data):
    rows=available(tag);co=sample(rows,tag)
    chosen=selected(data,items)
    outcomes=[]
    for p,c,o,r in chosen:
        _,ids=co[p,c]
        line=r['line'];anchor=line[:-1]+(o['anchor'],)
        alt=identity(line);good=identity(anchor)
        sig=r['signature'];m=r['m'];reply=r['answer'][0];sx=uci(line[:-1],line[-1])
        found=[]
        for j,g in enumerate(ids,1):
            san=rows[g][-1]
            for i in range(2+c,len(san),2):
                plies=tuple(san[:i])
                position=board(plies)
                k=position._transposition_key()
                if k==alt or k==good:continue
                if pressure(position,m,reply)!=sig:continue
                actual=uci(plies,san[i]);same=uci(plies[:-1],plies[-1])==sx
                found.append((j,plies,same,actual==m))
        outcomes.append([p,c,r['i'],int(bool(o['target'])),int(bool(o['control'])),found])
    with gzip.open('cue-'+tag+'.gz','wt') as f:json.dump(outcomes,f,separators=(',',':'))
    return outcomes
def load_cue(tag):
    with gzip.open('cue-'+tag+'.gz','rt') as f:return json.load(f)
def verify(b,m,reply,eng=None):
    v=evaluation(b,m,40000,eng)
    if not v:return None
    if v[0]<65 or v[1]-v[0]>20:return False
    r=evaluation(after(b,m),reply,40000,eng)
    if not r:return None
    return r[0]<=25
def evaluate_cue(tag,cases,items,eng=None):
    stats=Counter(n=len(cases))
    for p,c,idx,exact,control,found in cases:
        r=items[idx]
        seen=set()
        for j,plies,same,used in found:
            pos=board(tuple(plies))
            valid=verify(pos,r['m'],r['answer'][0],eng) if used or same else None
            for key in (['any','same_last'] if same else ['any']):
                for suffix,flag in [('',True),('_realized',used),('_valid',valid),('_realized_valid',valid and used),('_unsafe_rule',valid==False),('_ungraded',valid is None)]:
                    if flag:
                        stats[key+suffix+'_boards']+=1
                        seen.add(key+suffix)
                        if not exact:seen.add(key+suffix+'_extra')
        stats.update(seen)
    print(tag,dict(stats),flush=True)
    return dict(stats)
def main():
    items=catalog();sets={}
    for tag in ('jan','mar'):
        if '--make' in sys.argv:sets[tag]=find(tag,items,load_predictions(tag))
        else:sets[tag]=load_cue(tag)
        evaluate_cue(tag,sets[tag],items)
    if '--verify' in sys.argv:
        with Engine() as eng:stats={tag:evaluate_cue(tag,sets[tag],items,eng) for tag in sets}
        with open('transfer.json','w') as f:json.dump(stats,f,indent=2)
if __name__=='__main__':main()
