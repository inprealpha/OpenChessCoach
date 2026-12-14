import chess as c, chess.engine,json,csv,sys,os
p=json.load(open('middlep.json'));r=json.load(open('middleroots.json'))
e=c.engine.SimpleEngine.popen_uci(os.environ.get("STOCKFISH","stockfish"))
print(e.id,flush=True)
e.configure({'Threads':1,'Hash':16})
def score(b,limit,u=None):
    info=e.analyse(b,c.engine.Limit(nodes=limit),game=object(),root_moves=None if u==None else [c.Move.from_uci(u)])
    return info['score'].white().score(mate_score=2000),b.variation_san(info['pv'][:5])
rows=[];emit=[]
try:
 for y,x in zip(p,r):
    b=c.Board()
    for u in x['moves']:b.push_uci(u)
    for u in list(y)[:3]:
        if u not in x['options'] or y[u]<.08:continue
        offer=b.san(c.Move.from_uci(u))
        for t,recap in x['options'][u]:
          o=dict(line=x['name'],number=b.fullmove_number,fen=x['fen'],offer=offer,uci=u,p=round(y[u],6),rank=list(y).index(u)+1)
          for n in (16000,80000):
             root,pv=score(b,n)
             offered,opv=score(b,n,u)
             b.push_uci(u)
             o['take']=b.san(c.Move.from_uci(t))
             player,pvs=score(b,n)
             take,tpv=score(b,n,t)
             b.pop()
             o.update({k+str(n):v for k,v in dict(root=root,offerCP=offered,regret=offered-root,player=player,takeCP=take,cost=player-take,bestLine=pvs,tradeLine=tpv).items()})
          o['safe']=all(o['regret'+str(n)]<=35 and abs(o['root'+str(n)])<=150 for n in (16000,80000))
          o['costly']=all(o['cost'+str(n)]>=50 for n in (16000,80000))
          print(o['line'],o['number'],o['offer'],o['p'],o['take'],'bot',o['regret16000'],o['regret80000'],'player',o['cost16000'],o['cost80000'],o['safe'],o['costly'],o['bestLine80000'],o['tradeLine80000'],flush=True)
          rows.append(o)
          emit.append([c.STARTING_FEN,x['moves']+[u],1300])
finally:e.quit()
with open('middle.csv','w') as f:
 w=csv.DictWriter(f,list(rows[0]));w.writeheader();w.writerows(rows)
json.dump(emit,open('followjobs.json','w'))
