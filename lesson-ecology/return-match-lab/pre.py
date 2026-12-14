from show import *
a={int(k):v for k,v in json.load(open("contrasts.json")).items()}
x=a[427]
jobs=[]
for mode in ['D','W']:
 for r in range(1,8):
    old=dict(x,wr='b'+str(r))
    b=board(*map(c.parse_square,[old["wk"+mode],old['p'],old['bk'],old['wr'],'d7']))
    if not b or not b.is_legal(c.Move.from_uci('b'+str(r)+'b8')): continue
    print(mode,r,b.fen(),{b.san(c.Move.from_uci(k)):v for k,v in moves(b).items() if v==2})
    jobs.append([b.fen(),[],1300])
    jobs.append([b.fen(),[old['wr']+'b8'],1300])
json.dump(jobs,open('pre.json','w'))
