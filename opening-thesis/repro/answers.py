"""Evaluate how much natural choice a small set of offline alternatives covers."""
from coverage import *
from engine import evaluation,Engine
from language import COPY
from pathlib import Path
def observe():
    expected=json.load(open('coverage.json'))['reports']['may-15']['results']['optional-either']
    study_set=cases(json.load(open('selection.json')))
    public=json.load(open('public-counts.json'))
    eligible,keys=options_from_set(study_set,public)
    rows=available('may')
    co=sample(rows,'may',15)
    # The last learner decision is ply 9. Stop shortly after it.
    for row in rows:row[-1]=row[-1][:11]
    moves=histories(rows,co,keys)
    totals=Counter()
    arms=Counter(); choices=Counter()
    for (p,c),(prior,later) in co.items():
        past=observations(moves,prior)
        opts=matched(past,c,eligible)
        item=next((e for _,e,modes in opts if 'optional' in modes),None)
        if item is None:continue
        future=observations(moves,later)
        totals.update(results(item,future));totals['n']+=1
        x=future.get(item['xm'],[])
        if not x:continue
        m=x[0][1]
        choices[item['name'],item['direction'],m]+=1
    for k,v in totals.items():
        assert v==expected[k],(k,v,expected[k])
    assert sum(choices.values())==132
    return [[name,j,m,n] for (name,j,m),n in sorted(choices.items())]
def compare(counts):
    cards={c['key']:c for c in json.load(open('release/deck.json'))['cards']}
    proofs=json.load(open('release/proofs.json'))['cases']
    pool=cases(json.load(open('selection.json')))
    totals=Counter()
    with Engine() as eng:
        for name,j,m,n in counts:
            key=COPY[name]['key'];d=cards[key]['directions'][j]
            best=proofs[key][j]['depthSearch']['changed']['pv'][0]
            item=pool[name][j]
            assert item['mm']==d['habit'] and item['aa']==d['adjustment']
            totals['first_visits']+=n
            if m==d['habit']:totals['interrupted_move']+=n
            elif m==d['adjustment']:totals['adjustment']+=n
            elif m==best:totals['other_engine_top']+=n
            elif m in d['otherSound']:totals['other_checked']+=n
            else:
                totals['unlisted']+=n
                data=[evaluation(board(item['bad']),m,k,eng)[0] for k in (40000,160000)]
                totals['unlisted_within45_at40k']+=n*(data[0]<=45)
                totals['unlisted_within45_at160k']+=n*(data[1]<=45)
                totals['unlisted_within45_at_both']+=n*(max(data)<=45)
    assert totals['interrupted_move']==26 and totals['adjustment']==64
    print(dict(totals),flush=True)
    with open('answers.json','w') as f:json.dump(dict(totals),f,indent=2)
if __name__=='__main__':
    cache=Path('answer-counts.json')
    if not cache.exists():cache.write_text(json.dumps(observe(),separators=(',',':')))
    if '--count' not in sys.argv:compare(json.loads(cache.read_text()))
