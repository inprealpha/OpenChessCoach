"""Post-audit diagnostics. No modification to the frozen audit or any caption."""
import json, chess, collections, pathlib, re
from audit import step, replay, audit, wrapped, recaps
def view(split):
    report=json.load(open(split+'.audit.json'))
    rows=[json.loads(line) for line in open(split+'.jsonl')]
    tails=[]
    for i,notation,c,trace in report['errors']:
        y=rows[i]
        root=chess.Board(y['fen'])
        out=[]
        for branch,sans in zip(('played','better'),notation):
            board=root.copy()
            for j,uci in enumerate(y[branch]):
                if board.outcome() is not None or board.is_fifty_moves() or board.is_repetition():
                    tails.append({'i':i,'branch':branch,'stop':str(board.outcome()),'discarded':sans[j:],'fen':board.fen()})
                    break
                board.push_uci(uci)
            else:
                j=len(sans)
            out.append(replay(root,y[branch][:j],sans[:j]))
        (p,r,u,v),(b,t,w,_)=out
        s=r and step(b.post,r.m.uci())
        audit(root,p,r,u,v,b,t,w,s,c)
        print('One caption rechecked against terminal prefixes',y['c'],tails)
        print('Additional fields',{'sameReply':bool(s),'take':r.taken,'check':r.check,'bestcheck':b.check,'besttake':b.taken,'back':len(recaps(r)),'length':len(c['text']),'wrap260':wrapped(c['text'],260),'literal':re.findall(r'\b[a-h][1-8]\b',c['text'])})
        assert not s and r.taken and not recaps(r) and b.check and b.taken and wrapped(c['text'],260)<=2
    def group(rs):
        tiers=collections.Counter(r['c']['tier'] if r['c'] else 'skip' for r in rs)
        return {'n':len(rs),'contrast':tiers['contrast'],'specific':tiers['contrast']+tiers['line'],'any':len(rs)-tiers['skip'],'skip':tiers['skip']}
    games={ (r['player'],r['game']) for r in rows }
    groups={k:group([r for r in rows if r['grade']==k]) for k in ('Inaccuracy','Mistake','Blunder')}
    for z in sorted(set(r['band'] for r in rows)):
        groups['band'+str(z)]=group([r for r in rows if r['band']==z])
    fresh=set(r['fen'].split(' ')[0]+' '+r['side'] for r in rows)
    print(split,'games with moments',len(games),'of',report['meta']['games'], 'positions (placement and side)',len(fresh))
    print('Groups',groups)
    print('Games with any result',sum(any(r['c'] and (r['player'],r['game'])==g for r in rows) for g in games))
    print('Games with any specific',sum(any(r['c'] and r['c']['tier']!='board' and (r['player'],r['game'])==g for r in rows) for g in games))
    print('Games with any direct',sum(any(r['c'] and r['c']['tier']=='contrast' and (r['player'],r['game'])==g for r in rows) for g in games))
    pathlib.Path(split+'.diagnostic.json').write_text(json.dumps(dict(tails=tails,groups=groups),indent=2)+'\n')
    return set(report['meta']['samplePlayers'])
a,b=view('development'),view('test')
assert a.isdisjoint(b)
print('Player split verified', len(a),len(b))
