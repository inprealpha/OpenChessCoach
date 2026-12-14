from siblings import *
from engine import *
def population(rows):
    hist=defaultdict(list)
    for i,(date,players,*_) in enumerate(rows):
        if date>='2013.01.15':break
        for c,p in enumerate(players): hist[p,c].append(i)
    return {pc:(ids[-15:],[]) for pc,ids in hist.items() if len(ids)>=15}
def prepare(rows):
    seen,children=prefix_counts(rows)
    co=population(rows)
    print('population',len(co),flush=True)
    output=pairs(rows,co,seen,children,10,2)
    pairs_count=Counter((line,m) for lis in output.values() for line,m,*_ in lis)
    pool={}
    for (line,m),n in sorted(pairs_count.items(),key=lambda x:-x[1]):
        b=board(line)
        sf=tuple(line)+(b.san(chess.Move.from_uci(m)),)
        hits=seen[sf]
        if hits<1:continue
        pool[line,m] = (n,hits,seen[line],seen[line[:-1]])
    print('played target globally',len(pool),'by support',[(k,sum(n>=k for n,*_ in pool.values())) for k in (1,2,3,5,8)],flush=True)
    with gzip.open('pool.gz','wt',compresslevel=2) as f:
        json.dump([[[*pc], [[line,m,alts,count] for line,m,alts,count,*rest in lis if (line,m) in pool]] for pc,lis in output.items()],f,separators=(',',':'))
    with open('events.json','w') as f:
        json.dump([[line,m,*rest] for (line,m),rest in pool.items()],f,separators=(',',':'))
    return pool
def events():
    return {(tuple(line),m):rest for line,m,*rest in json.load(open('events.json'))}
def options():
    with gzip.open('pool.gz','rt') as f:
        return {tuple(pc):[(tuple(line),m,dict(alts),count) for line,m,alts,count in choices] for pc,choices in json.load(f)}
def screen(targets,nodes,floor):
    rare=Counter()
    result={}
    print('evaluating',nodes,'on',len(targets))
    with Engine() as eng:
        for (line,m),args in targets.items():
            loss,eval,pv,resp=evaluation(board(line),m,nodes,eng)
            if loss>=floor:result[line,m]=args
            if loss>=100:
                key='capture' if resp and after(board(line),m).is_capture(chess.Move.from_uci(resp[0])) else 'other'
                rare[key]+=1
    print('remaining',len(result),rare,flush=True)
    return result
if __name__=='__main__':
    pool=prepare(load()) if '--prepare' in sys.argv else events()
    if '--statistics' not in sys.argv:
        pool=screen(pool,2200,75)
        pool=screen(pool,10500,85)
        pool=screen(pool,40000,90)
