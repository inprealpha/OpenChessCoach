"""Exhaustive reciprocal matches inside the actual early-game candidate library."""
from proofs import *
from study import catalog
def switches(items):
    return [(r,q) for r in items for q in items if r['i']<q['i'] and r['line'][:-1]==q['line'][:-1]
        and r['line'][-1] in q['control'] and q['line'][-1] in r['control']]
def reciprocal_choices(items):
    out={}
    for r,q in switches(items):
        key=f"{r['i']}-{q['i']}"
        out[key]=[]
        for a,b in [(r,q),(q,r)]:
            good=b['line'];bad=a['line']
            san=board(bad).san(chess.Move.from_uci(a['m']))
            out[key].append(dict(stem=good[:-1],g=good[-1],x=bad[-1],m=san,
                     p=after(board(bad),a['m']).san(chess.Move.from_uci(a['answer'][0])),
                     a=board(bad).san(chess.Move.from_uci(b['m'])),
                     mm=a['m'],pp=a['answer'][0],aa=b['m'],good=good,bad=bad))
    return out
def summary_stats(item,d):
    cap=max(d['cost'],d['alt_cost'])
    changed=d['bad'][0]+d['parent'][0]
    return dict(safe=d['cost'],bad=d['swing'],alternative=d['alt_cost'],parent=changed,reply=d['reply_cost'],top=d['p_top'],
                safeCp=-d['g_m'][0],badCp=-d['x_m'][0],replyUci=d['x_m'][1][0],n=d['n'])
def strict(x):
    return x['safe']<=45 and x['safeCp']>=-110 and x['bad']>=70 and x['badCp']<=20 and x['bad']-x['safe']>=50 and x['parent']<=100 and x['reply']<=15
def matrix(n,eng=None):
    sw=reciprocal_choices(catalog())
    stats={}
    for k,items in sw.items():
        rows=[details(i,n,eng,root=True) for i in items]
        if not all(rows):continue
        measures=[summary_stats(i,d) for i,d in zip(items,rows)]
        flags=[strict(x) for x in measures]
        stats[k]=dict(lines=measures,passes=all(flags))
        tag='++' if all(flags) else '--'
        hdr=items[0]
        print(tag,n,k,' '.join(hdr['stem']),'|',hdr['g'],hdr['x'],'|',hdr['m'],hdr['a'],'|',
              *((x['safe'],x['bad'],x['reply'],x['parent'],x['replyUci']) for x in measures),flush=True)
    print('total',len(stats),'passed',sum(x['passes'] for x in stats.values()),flush=True)
    return stats
if __name__=='__main__':
    if '--make' in sys.argv:
        with Engine() as eng:
            for n in (160000,850000):
                stats=matrix(n,eng)
                with open(f'cross-{n}.json','w') as f:json.dump(stats,f,separators=(',',':'))
    else:matrix(int(sys.argv[1]))
