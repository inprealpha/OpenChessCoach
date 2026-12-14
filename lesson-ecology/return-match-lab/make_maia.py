from show import *
import json, sys
ratings=(900,1300,1800)
X={int(k):v for k,v in json.load(open("contrasts.json")).items()}
F=[];jobs=[]
for i,x in X.items():
 if len(x["ww"])!=1:continue
 for mode in ["D","W"]:
    old=x['pre'][0]
    b=pos(x,mode,old)
    pre=b.fen()
    offer=old+x['br']
    trade=x['wr']+x['br']
    kx=x['bk']+x['br']
    z=moves(b)
    assert set(z.values())=={2},(z,x)
    b.push_uci(offer)
    assert moves(b)==x[mode]
    b.push_uci(trade)
    b.push_uci(kx)
    winners=[k for k,v in moves(b).items() if v==2]
    assert bool(winners)==(mode=='W')
    item={"id":i,"mode":mode,"pre":pre,"offer":offer,"trade":trade,"kx":kx,"wins":x['w'+mode.lower()],"winKPK":winners}
    for rating in ratings:
        for turn in [0,1,3]:
            j=[pre,[offer,trade,kx][:turn],rating]
            if j not in jobs: jobs.append(j)
            item[str(rating)+'_'+str(turn)]=jobs.index(j)
    F.append(item)
json.dump(F,open('inputs.json','w'),indent=2)
json.dump(jobs,open('jobs.json','w'))
print(len(F),len(jobs))
