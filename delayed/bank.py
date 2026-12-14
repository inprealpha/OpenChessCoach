"""Exploratory source bank of legal one-move safety probes from development."""
import chess, json
from extract import unsafe_choices,actions,state
from collections import Counter

def rank_policy(prior):
    return [u for u in prior.get('ranks',[]) if u]

def get_development():
    from itertools import islice
    index={(x['who'],x['g']):x for x in map(json.loads,open('events.jsonl')) if x['split']=='development'}
    assert len(index)==192
    with open('../laboratory/grades.jsonl') as gg,open('../laboratory/prior.jsonl') as pr:
        for g,p in zip(map(json.loads,gg),map(json.loads,pr),strict=True):
            if g['split']!='development': continue
            assert (g['player'],g['game'])==(p['player'],p['game'])
            e=index[g['player'],g['game']+1]
            for row in e['rows']:
                if not row['mate']: continue
                i=row['ply']-1
                prev=g['moves'][i-1]
                m=g['moves'][i]
                b=chess.Board(m['fenBefore'])
                prevcap=chess.Move.from_uci(prev['uci']).to_square if 'x' in prev['san'] else None
                ranks=rank_policy(p['features'].get(str(i+1),{}))
                unsafe=unsafe_choices(b)
                flags={k:actions(b,chess.Move.from_uci(k),prevcap) for k in unsafe}
                assert set(unsafe.values())=={False,True}
                direction=[]
                for j in range(3):
                    legal=set(flag[j] for flag in flags.values())
                    safe=set(flags[k][j] for k,bad in unsafe.items() if not bad)
                    direction.append(int(next(iter(safe))) if len(legal)==2 and len(safe)==1 else None)
                pos=dict(player=e['who'],g=e['g'],ply=row['ply'],before=prev['fenBefore'],last=prev['uci'],
                         fen=m['fenBefore'],ranked=ranks,engine=m['candidates'][0]['uci'],score=m['candidates'][0]['score'],played=m['uci'],
                         risk=[k for k in unsafe if unsafe[k]],legal=len(unsafe),dir=direction)
                yield pos
if __name__=='__main__':
    rows=list(get_development())
    with open('bank.json','w') as out: json.dump(rows,out)
    print(len(rows),Counter(tuple(x['dir']) for x in rows))
    for i,x in enumerate(rows):
        if any(d is not None for d in x['dir']) and set(x['ranked'])&set(x['risk']) and x['engine'] not in x['risk']:
            print(i,x['dir'],x['ply'],x['fen'],x['last'],x['engine'],x['score'],x['ranked'],len(x['risk']),x['legal'])
