"""A few extra checked alternatives for free-board attempts. No theoretical move list is displayed."""
from build_deck import *
from human import get_cache
def additions(candidate,item,depth,pop):
    x=item['bad'];b=board(x)
    root=depth.analyse(b); assert root
    principal=root[1][0]
    scored=pop['1500 '+' '.join(history(x))]
    # The model is only a source of plausible moves to check. It never judges merit.
    options=[m for m,q in scored.items() if q>=.10 and m not in (item['mm'],item['aa'],principal)][:2]
    return options
def run():
    pop=get_cache();all_items=candidates(); pool={}; n=0
    with Depth(22,True) as eng,Engine() as sf:
        for tag in json.load(open('planned.json')):
            pool[tag]=[]
            for item in all_items[tag]:
                b=board(item['bad'])
                root=eng.analyse(b);out={}
                for alt in additions(tag,item,eng,pop):
                    checks={}
                    for limit in (160000,850000):
                        diff,best,_,_=evaluation(b,alt,limit,sf)
                        checks[str(limit)]=diff
                        if diff>45:break
                    if max(checks.values())>45:continue
                    pos=after(b,alt);value=eng.analyse(pos)
                    loss=headroom(root[0],-value[0],root[1][0]==alt)
                    if loss>=.09 or -value[0]<=-120:continue
                    out[alt]=dict(fen=pos.fen(),sideToMoveCp=value[0],depth=value[2],nodes=value[3],pv=value[1],san=describe(pos,value[1]),loss=round(loss,6),nodeGaps=checks)
                    n+=1
                pool[tag].append(out)
                print(tag,item['x'],list(out),flush=True)
    print('extra accepted',n)
    with open('alternatives.json','w') as f:json.dump(pool,f,separators=(',',':'))
if __name__=='__main__':run()
