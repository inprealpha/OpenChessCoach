"""Is there a human-plausible third move that is sound in BOTH positions?
Only test the top maximin Maia move, never count failures as evidence that none exists."""
from build_deck import *
from human import get_cache
def run():
    probs=get_cache();all_items=candidates();summary={}
    with Depth(22,True) as depth,Engine() as fish:
        for name in json.load(open('selection.json')):
            items=all_items[name]
            if len(items)!=2:continue
            one,two=items
            prior=[probs['1500 '+' '.join(history(item['bad']))] for item in items]
            both=set(prior[0])&set(prior[1])-{one['mm'],two['mm']}
            ranking=sorted(both,key=lambda m:(-min(u[m] for u in prior),m))
            if not ranking:continue
            m=ranking[0]; proof=[];accepted=True
            for item in items:
                b=board(item['bad']);pos=after(b,m)
                root=depth.analyse(b)
                nodes={str(n):evaluation(b,m,n,fish)[0] for n in (160000,850000)}
                value=depth.analyse(pos)
                loss=headroom(root[0],-value[0],root[1][0]==m)
                accepted&=(max(nodes.values())<=45 and loss<.09 and -value[0]>-120)
                proof.append(dict(fen=pos.fen(),sideToMoveCp=value[0],depth=value[2],nodes=value[3],pv=value[1],san=describe(pos,value[1]),loss=round(loss,6),nodeGaps=nodes))
            summary[name]=dict(move=m,accepted=accepted,proof=proof,frequencies=[u[m] for u in prior])
            print(name,m,accepted,[v['loss'] for v in proof],flush=True)
    with open('common.json','w') as f:json.dump(summary,f,indent=1,allow_nan=False)
if __name__=='__main__':run()
