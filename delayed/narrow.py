"""Exploratory sensitivity. Exactly legal mate risk versus credible choices."""
from math import comb,prod
from collections import Counter,defaultdict
import json,hashlib
from pathlib import Path
from replay import read_games,DAY

def eligibility():
    import chess
    from extract import unsafe_choices
    source=Path('../laboratory/prior.jsonl')
    assert hashlib.sha256(source.read_bytes()).hexdigest()=='6ff1eef31815dacbbe565f606aa0d501cf2ed8e45ec92cbff9bb773dc020dd5c'
    test=read_games()[1]
    index={(g['who'],g['g']):g for gs in test for g in gs}
    rows=[]
    def lines(path):
        with open(path) as src:
            yield from src
    for raw,p in zip(lines('../laboratory/grades.jsonl'),lines(source),strict=True):
        g=json.loads(raw)
        if g['split']!='test' or g['game']+1 not in range(6,13): continue
        p=json.loads(p)
        assert (p['player'],p['game'])==(g['player'],g['game'])
        uid=g['player']
        number=g['game']+1
        grace=(g['stamp']-index[uid,5]['t'])/DAY
        events=index[uid,number]['rows']
        for x in events:
            if not (x['fresh'] and x['mate']): continue
            m=g['moves'][x['ply']-1]
            b=chess.Board(m['fenBefore'])
            danger=unsafe_choices(b)
            assert set(danger.values())=={True,False}
            h=p['features'].get(str(x['ply']))
            vals=dict(who=uid,g=number,lag=grace,all=True,available=bool(h and h.get('ranks')))
            root=m['candidates'][0]['score']
            assert vals['available']==(abs(h['before'])<=.90)
            vals['within300']='cp' in root and abs(root['cp'])<=300
            vals['unranked']=not vals['available']
            vals['already_mated']=vals['unranked'] and root.get('mate',0)<0
            vals['deep_deficit']=vals['unranked'] and root.get('cp',0)<=-980
            if vals['available']:
                ranks=h['ranks']
                assert h['n']==len(danger) and h['check']==b.is_check()
                assert len(ranks)==len(set(ranks)) and all(k in danger for k in ranks)
                assert len(ranks)==min(3,len(danger)) and h['top']==ranks[0]
                # Plain forcing-order shortlist. Break ties lexicographically.
                def order(m):
                    return (not b.gives_check(m),not b.is_capture(m),m.uci())
                forced=[m.uci() for m in sorted(b.legal_moves,key=order)[:len(ranks)]]
                size=len(ranks)
                bad=sum(danger.values())
                n=len(danger)
                mixed=lambda moves:len({danger[k] for k in moves})==2
                vals.update(human=mixed(ranks),both300=mixed(ranks) and vals['within300'],forced=mixed(forced),
                            risk1=danger[ranks[0]],risk3=any(danger[k] for k in ranks),
                            random=1-(comb(bad,size)+comb(n-bad,size))/comb(n,size),
                            at_random=bad/n)
            assert danger[m['uci']]==x['allowed']
            vals.update(miss=x['allowed'],punished=x['punished'])
            rows.append(vals)
    return rows

def summary(rows):
    out={}
    for key in ['all','available','human','risk3','risk1','forced','within300','both300','unranked','already_mated','deep_deficit']:
        subset=[v for v in rows if v.get(key)]
        counts=Counter(v['who'] for v in subset)
        games=defaultdict(set)
        for v in subset: games[v['who']].add(v['g'])
        out[key]=dict(cases=len(subset),people=len(counts),two_games=sum(len(x)>=2 for x in games.values()),
                      miss=sum(v['miss'] for v in subset),miss_people=len({v['who'] for v in subset if v['miss']}),
                      punished=sum(v['punished'] for v in subset))
    for key in ['random','at_random']:
        groups=defaultdict(list)
        for row in rows:
            if row.get('available'): groups[row['who']].append(row)
        out[key]=dict(cases=sum(row.get(key,0) for row in rows),
                      people=sum(1-prod(1-r[key] for r in group) for group in groups.values()),
                      miss=sum(row.get(key,0) for row in rows if row['miss']))
    return out

if __name__=='__main__':
    rows=eligibility()
    main=[x for x in rows if x['g']<=10]
    assert len(main)==218
    result=dict(window=summary(main),day2=summary([x for x in rows if x['lag']>=2]),day7=summary([x for x in rows if x['lag']>=7]))
    print(json.dumps(result,indent=2))
