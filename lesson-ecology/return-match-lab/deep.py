import csv,os,chess as c,chess.engine,json
r=json.load(open('middleroots.json'))
e=c.engine.SimpleEngine.popen_uci(os.environ.get("STOCKFISH","stockfish"))
e.configure({'Threads':1,'Hash':16})
def score(b,u=None):
    info=e.analyse(b,c.engine.Limit(nodes=320000),game=object(),root_moves=None if u==None else [c.Move.from_uci(u)])
    return info['score'].white().score(mate_score=2000),b.variation_san(info['pv'][:9])
rows=list(csv.DictReader(open('middle_data.csv')))
try:
 for o in rows:
    if o['safe']!='True':continue
    b=c.Board()
    for u in next(x for x in r if x['fen']==o['fen'])['moves']:b.push_uci(u)
    root,pv=score(b)
    offered,opv=score(b,o['uci'])
    b.push_uci(o['uci'])
    player,pvs=score(b)
    take,tpv=score(b,b.parse_san(o['take']).uci())
    o.update(dict(root320k=root,offerCP320k=offered,regret320k=offered-root,player320k=player,takeCP320k=take,cost320k=player-take,bestLine320k=pvs,tradeLine320k=tpv))
    print(o['line'],o['number'],o['offer'],o['take'],'bot',offered-root,'player',player-take,pvs,tpv,flush=True)
finally:e.quit()
with open('mid_deep.csv','w') as f:
 w=csv.DictWriter(f,list(rows[0]));w.writeheader();w.writerows(rows)
