"""Purely historical matching of compact one-way and reciprocal contrast cards.
The post-cutoff examples check availability. They never select cards."""
from study import *
from certify import candidates,reciprocal_choices
from siblings import prefix_counts
from human import history
from functools import lru_cache
import hashlib
from collections import defaultdict
from pathlib import Path
def rates(study_set,rows=None):
    if rows is None:rows=available('jan')
    seen,_=prefix_counts(rows)
    result={}
    for key,variants in study_set.items():
        v=[]
        for i in variants:
            def count(seq):return seen[seq]
            g=i['good'];x=i['bad'];m=i['mm'];p=i['pp']
            gm=g+(board(g).san(chess.Move.from_uci(m)),)
            xm=x+(board(x).san(chess.Move.from_uci(m)),)
            xmp=xm+(board(xm).san(chess.Move.from_uci(p)),)
            entry=dict(parent=count(i['stem']),usual=count(g),usualMove=count(gm),changed=count(x),changedMove=count(xm),observedReply=count(xmp))
            v.append(entry)
        result[key]=v
    return result
def options_from_set(study_set,public):
    index=[]; keys=set()
    for key,variants in study_set.items():
        for j,item in enumerate(variants):
            good=identity(item['good']);bad=identity(item['bad'])
            keys.update([good,bad])
            v=public[key][j]
            index.append(dict(name=key,direction=j,type='two' if len(variants)==2 else 'one',side=len(item['good'])%2,
                          gm=good,xm=bad,m=item['mm'],a=item['aa'],p=item['pp'],rate=v['changed']/v['parent']))
    return index,keys
def histories(rows,co,keys):
    game_moves={}
    todo={gid for a,b in co.values() for gid in a+b}
    for gid in sorted(todo):
        san=rows[gid][-1]
        compact={}
        for i in range(2,len(san)):
            line=tuple(san[:i]);key=identity(line)
            if key not in keys or key in compact:continue
            m=uci(line,san[i])
            p=uci(line+(san[i],),san[i+1]) if i+1<len(san) else None
            compact[key]=(m,p)
        if compact:game_moves[gid]=compact
    return game_moves
def observations(game_moves,ids):
    matches=defaultdict(list)
    for j,i in enumerate(ids,1):
        for k,(m,p) in game_moves.get(i,{}).items():matches[k].append((j,m,p))
    return matches
def matched(early,c,entries):
    out=[]
    for i,e in enumerate(entries):
        if e['side']!=c:continue
        g=early.get(e['gm'],());x=early.get(e['xm'],())
        if not g and not x:continue
        regular=sum(a==e['m'] for _,a,__ in g)
        interrupt=sum(a==e['m'] for _,a,__ in x)
        direct=bool(x and x[-1][1]==e['m'])
        known=regular>=1 and (regular+interrupt)>=2
        repeat=regular>=2
        new=repeat and not x
        repair=regular>=1 and direct
        skip=repeat and x and not direct
        both=regular>=1 and any(a==e['a'] for _,a,__ in x)
        modes=[mode for mode,ok in [
            ('single',regular>=1),('history',known),('repeat',repeat),('new',new),('prior_problem',repair),
            ('skip',skip),('optional',new or repair),('any_recent_error',direct),('known_both',both)
        ] if ok]
        if not modes:continue
        # Only the past and public January rates can break ties.
        score=(int(repair),regular*e['rate'],regular,len(x),-i)
        out.append((score,e,modes))
    return sorted(out,key=lambda t:t[0],reverse=True)
def results(e,future):
    g=future.get(e['gm'],[]);x=future.get(e['xm'],[])
    m=e['m'];p=e['p'];a=e['a']
    records={}
    for n in (1,5,10):
        records[f'either_{n}']=int(any(j<=n for j,_,__ in g+x))
        records[f'changed_{n}']=int(any(j<=n for j,_,__ in x))
    records.update(usual=int(bool(g)),both=int(bool(g and x)),usualPlayed=int(any(move==m for _,move,__ in g)),
             habitPlayed=int(any(move==m for _,move,__ in x)),replyPlayed=int(any(move==m and counter==p for _,move,counter in x)),
             triedAlternative=int(any(move==a for _,move,__ in x)),
             firstHabit=int(bool(x) and x[0][1]==m),firstAlternative=int(bool(x) and x[0][1]==a))
    return records
def stat(co,moves,entries):
    counts=defaultdict(Counter); people=defaultdict(set)
    candidates=Counter();top_choices=Counter();totals=Counter()
    for (p,c),(ids,later) in co.items():
        totals['black' if c else 'white']+=1
        opts=matched(observations(moves,ids),c,entries)
        if not opts:continue
        chosen={}
        for score,e,modes in opts:
            for mode in modes:
                for key in ('either',e['type']):
                    chosen.setdefault((mode,key),e)
        for mode,name in {('history',e['name']) for score,e,modes in opts if 'history' in modes}:candidates[name]+=1
        fut=observations(moves,later)
        for (mode,kind),e in chosen.items():
            if mode=='optional' and kind=='either':top_choices[e['name']]+=1
            key=mode+'-'+kind
            counts[key].update(results(e,fut));counts[key].update(n=1)
            counts[key]['black' if c else 'white']+=1
            people[key].add(p)
    return dict(allSides=len(co),people=len({p for p,c in co}),colours=dict(totals),eligibleByItem=dict(candidates),selectedByItem=dict(top_choices),
                results={k:dict(v,persons=len(people[k])) for k,v in sorted(counts.items())})
def report(tag,train,result):
    print(tag,train,result['allSides'],result['people'])
    for k,v in result['results'].items():
        if k.startswith(('known_both','skip','single','any_recent')) and not k.endswith('-either'):continue
        print(k,*[v[q] for q in ['n','persons','either_1','either_5','either_10','changed_10','usual','both','habitPlayed','firstHabit','replyPlayed']])
def cases(selection):
    return {k:v for k,v in candidates().items() if k in selection}
def evaluate(study_set,public,tags):
    entries,keys=options_from_set(study_set,public)
    all_reports={}
    for tag in tags:
        rows=available(tag)
        groups={n:sample(rows,tag,n) for n in (10,15,25)}
        combined={i:pair for i,pair in enumerate(pair for co in groups.values() for pair in co.values())}
        game_moves=histories(rows,combined,keys)
        for n,co in groups.items():
            result=stat(co,game_moves,entries)
            report(tag,n,result)
            all_reports[f'{tag}-{n}']=result
    return all_reports
def main():
    selection=json.load(open('selection.json'))
    study_set=cases(selection)
    assert set(study_set)==set(selection)
    public=rates(study_set)
    reports=evaluate(study_set,public,sys.argv[1:])
    out=dict(items=len(study_set),twoWay=sum(len(v)==2 for v in study_set.values()),selected=selection,reports=reports)
    with open('coverage.json','w') as f:json.dump(out,f,indent=1)
if __name__=='__main__':main()
