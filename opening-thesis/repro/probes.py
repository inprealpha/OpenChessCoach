"""Two optional later checks. Neither enters card selection or compact-deck coverage."""
from build_deck import *
from pathlib import Path
TESTS=[
 ('78-83','italian-f6','Ng5','The bishop stayed home. Trace the queen’s path to g5.','The pawn went to d6. It blocks neither e7 nor f6, so the queen can take on g5.'),
 ('4-65','open-game-knight','Nxe5','Who guards e5 this time?','Black’s knight stayed home, but the pawn on d6 can take a knight that lands on e5.')
]
def run():
    all_cases=reciprocal_choices(catalog())
    public=rates({k:all_cases[k] for k,*_ in TESTS})
    result=[]
    with Depth(22,True) as eng:
        for key,card,m,question,why in TESTS:
            index,item=next((j,i) for j,i in enumerate(all_cases[key]) if i['m']==m)
            x=item['bad']
            positions,data,costs=freeze(item,eng)
            fixed=fixed_proof(item)
            assert costs['allPassed'],(key,costs)
            assert data['afterHabit'][1][0]==item['pp']
            top=data['changed'][1][0]
            result.append(dict(card=card,position=history(x),changedReply=uci(item['stem'],x[-1]),
                              question=question,why=why,comparison=[item['mm'],item['aa']],pressureMove=item['mm'],
                              counter=item['pp'],adjustment=item['aa'],otherSound=[] if top==item['aa'] else [top],
                              publicCounts=public[key][index],depth22=dict(checks=costs,boards={k:dict(fen=positions[k].fen(),cp=v[0],pv=v[1],depth=v[2],nodes=v[3]) for k,v in data.items()}),nodeChecks=fixed))
            print(key,card,costs,flush=True)
    Path('probes.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':run()
