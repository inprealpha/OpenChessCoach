"""Descriptive table of earlier actual counters versus merely available ones."""
from readiness import *
def receipt(tag,items):
    rows=available(tag)
    groups=sample(rows,tag)
    records=unique_positions(load_predictions(tag),items)
    results=defaultdict(Counter)
    for p,c,o,r in records:
        if not o['exact'] or o['exact'][-1]!=r['m']:continue
        ids,later=groups[p,c]; line=r['line'];n=len(line)
        prior=[]
        for i in ids:
            san=rows[i][-1]
            if len(san)<=n or tuple(san[:n])!=line:continue
            m=uci(line,san[n])
            a=uci(line+(san[n],),san[n+1]) if len(san)>n+1 else None
            prior.append((m,a))
        assert [a for a,b in prior]==o['exact'] and prior[-1][0]==r['m']
        counter=r['answer'][0]
        actual=prior[-1][1];witnessed=any(m==r['m'] and a==counter for m,a in prior)
        mode='ended' if actual is None else 'played' if actual==counter else 'different'
        _,later_move,later_reply=o['target'][0]
        score=evaluation(board(line),later_move,40000)
        assert score is not None
        verdict=score[0]<=45
        for label in ('last_'+mode,'ever_played' if witnessed else 'never_played'):
            results[label].update(n=1,repeat=int(later_move==r['m']),viable=int(verdict),
                   repeated_and_counter=int(later_move==r['m'] and later_reply==counter))
    return {k:dict(v) for k,v in results.items()}
def run():
    items=catalog()
    all_months={}
    for tag in ('jan','mar','may'):
        result=receipt(tag,items)
        print(tag,result,flush=True)
        all_months[tag]=result
    with open('receipt.json','w') as f:json.dump(all_months,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
