"""How often does the exact decision arise in the very next game, including colour uncertainty?"""
from coverage import *
from collections import defaultdict,Counter

def outcome(item,p,game_ids,moves,rows,k):
    value=Counter()
    for j,gid in enumerate(game_ids[:k]):
        if rows[gid][1][item['side']]!=p:continue
        value['correct_colour']=1
        prefix=item['stem'];san=rows[gid][-1];n=len(prefix)
        if len(san)>n+1 and tuple(san[:n])==prefix:
            value['same_stem_decision']=1
            b=board(tuple(san[:n+1]))
            if b.is_legal(chess.Move.from_uci(item['m'])):value['stem_habit_legal']=1
            if b.parse_san(san[n+1]).uci()==item['m']:
                value['stem_habit_played']=1
                if san[n] not in item['named']:value['other_stem_habit']=1
        one=moves.get(gid,{})
        g=one.get(item['gm']);x=one.get(item['xm'])
        if g or x:value['either']=1
        if g:
            value['usual']=1
            if g[0]==item['m']:value['usual_habit']=1
        if x:
            value['changed']=1
            if x[0]==item['m']:
                value['changed_habit']=1
                if x[1]==item['p']:value['counter']=1
            elif x[0]==item['a']:value['adjustment']=1
            else:value['other']=1
    return value

def adjacent_sample(rows):
    earlier=defaultdict(list);later=defaultdict(list)
    for gid,row in enumerate(rows):
        side=earlier if row[0]<'2013.05.16' else later
        for c,p in enumerate(row[1]):side[p,c].append(gid)
    return {key:(ids[-15:],later[key][:10]) for key,ids in earlier.items() if len(ids)>=15 and len(later[key])>=10}

def run():
    adjacent='--adjacent' in sys.argv
    selection=json.load(open('selection.json'))
    pool=cases(selection)
    entries,keys=options_from_set(pool,json.load(open('public-counts.json')))
    for entry in entries:
        branch=pool[entry['name']][entry['direction']]
        entry['stem']=branch['stem'];entry['named']=(branch['g'],branch['x'])
    rows=available('may');co=adjacent_sample(rows) if adjacent else sample(rows,'may')
    people={p for p,c in co}
    merged=defaultdict(list)
    for gid,row in enumerate(rows):
        row[-1]=row[-1][:11]
        if row[0]<'2013.05.16':continue
        for p in row[1]:
            if p in people and len(merged[p])<10:merged[p].append(gid)
    assert all(len(ids)==10 for ids in merged.values()) and set(merged)==people
    combined=dict(co)
    for p in merged:combined[p]=([],merged[p])
    moves=histories(rows,combined,keys)
    choices=[];per_person=defaultdict(list)
    for (p,c),(prior,later) in co.items():
        eligible=[(s,e,m) for s,e,m in matched(observations(moves,prior),c,entries) if 'optional' in m]
        if not eligible:continue
        s,e,modes=eligible[0]
        record=(p,c,s,e,later,'direct' if 'prior_problem' in modes else 'optional')
        choices.append(record);per_person[p].append(record)
    chosen=[max(records,key=lambda t:(t[2],-t[1])) for records in per_person.values()]
    result={'eligible_sides':len(co),'eligible_people':len(people),'eligible_both':sum((p,0) in co and (p,1) in co for p in people)}
    for name,subset in [('perColour',choices),('oneEach',chosen),('oneEachBothEligible',[r for r in chosen if (r[0],0) in co and (r[0],1) in co])]:
        data={}
        for mode in ('all','direct','optional'):
            sub=[r for r in subset if mode=='all' or r[-1]==mode]
            data[mode]=dict(n=len(sub))
            for rule in ('sameColour','allColours'):
                if name=='perColour' and rule=='allColours':continue
                measured={}
                for k in (1,5,10):
                    counts=Counter()
                    for p,c,s,e,later,kind in sub:
                        games=later if rule=='sameColour' else merged[p]
                        counts.update(outcome(e,p,games,moves,rows,k))
                    measured[str(k)]={key:counts[key] for key in ('correct_colour','same_stem_decision','stem_habit_legal','stem_habit_played','other_stem_habit','either','usual','usual_habit','changed','changed_habit','counter','adjustment','other')}
                data[mode][rule]=measured
                print(name,mode,rule,len(sub),measured['1'],flush=True)
        result[name]=data
    if not adjacent:
        expected=json.load(open('coverage.json'))['reports']['may-15']['results']['optional-either']
        assert len(choices)==expected['n'] and len(chosen)==expected['persons']
        for k in (1,5,10):
            checked=result['perColour']['all']['sameColour'][str(k)]
            for state in ('either','changed'):assert checked[state]==expected[state+'_'+str(k)]
        assert checked['changed_habit']==expected['habitPlayed']
        assert checked['counter']==expected['replyPlayed']
        assert checked['usual_habit']==expected['usualPlayed']
    with open('next-adjacent.json' if adjacent else 'next-game.json','w') as f:json.dump(result,f,indent=2,allow_nan=False)
if __name__=='__main__':run()
