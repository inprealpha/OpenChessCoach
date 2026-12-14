"""Test whether repeated opponents or a single opening account for the observed earlier-choice signal."""
from memory import *
from study import available,sample
def analyze(tag,items,probs,costs):
    data=load_predictions(tag)
    rows=available(tag); co=sample(rows,tag)
    group=unique_positions(data,items)
    labels=label(probs,group,costs)
    seen=defaultdict(set)
    cutoff='2013.'+{'jan':'01','mar':'03'}[tag]+'.16'
    for date,players,*_ in rows:
        if date>=cutoff:break
        w,b=players
        seen[w].add(b);seen[b].add(w)
    differs=0
    for (p,c,o,r),z in zip(group,labels,strict=True):
        ids,future=co[p,c]
        j=o['target'][0][0]
        enemy=rows[future[j-1]][1][1-c]
        unknown=enemy not in seen[p] and all(rows[g][1][1-c]!=enemy for g in future[:j-1])
        line=r['line'];obj=identity(line)
        early_moves=[a for _,a,__ in collect(rows,ids,c,{obj}).get(obj,[])]
        differs+=int(early_moves!=o['exact'])
        z.update(new_opponent=unknown,turn=len(line)//2+1,scandinavian=line==('e4','d5'),queen=line==('d4','d5'),recent=bool(o['exact']))
    return labels,differs
def run():
    items=catalog();probs=get_cache();costs=json.load(open('cost-40000.json'))
    a,da=analyze('jan',items,probs,costs)
    b,db=analyze('mar',items,probs,costs)
    data={'historicalPrefixDiffersFromExactBoard':dict(jan=da,mar=db)}
    for key,subset in [('newOpponent',[z for z in b if z['new_opponent']]),('earlierOpponent',[z for z in b if not z['new_opponent']]),
                        ('withoutScandinavian',[z for z in b if not z['scandinavian']]),
                        ('withoutFirstTwo',[z for z in b if not z['scandinavian'] and not z['queen']]),
                        ('turn2',[z for z in b if z['turn']==2]),('turn3plus',[z for z in b if z['turn']>=3]),
                        ('turn4plus',[z for z in b if z['turn']>=4]),('hasHistory',[z for z in b if z['recent']])]:
        if len(subset)<3:continue
        result=compare(a,subset,['maia_rating','previous_action','previous_quality'])
        data[key]=dict(summary=summarize(subset),comparison=result)
        print(key,len(subset),result['previous_quality'])
    print('different histories',da,db)
    with open('sensitivity.json','w') as f:json.dump(data,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
