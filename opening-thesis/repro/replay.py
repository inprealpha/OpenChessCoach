"""Independently replay engine searches from only a release directory, Stockfish and python-chess.
No training histories, personal data, weights, application checkout or previous search cache required.
"""
from pathlib import Path
from collections import Counter
import argparse,hashlib,json,os,sys
import chess,chess.engine

def schedule(path,chosen,limits):
    def read(name):return json.loads((path/(name+'.json')).read_text())
    evidence=read('proofs')['cases']
    wanted=set(chosen) if chosen else set(evidence)
    if not wanted.issubset(evidence):raise ValueError('Use card keys from deck.json')
    work={}
    def add(fen,limit,cp,pv=()):
        if limit not in limits:return
        key=(limit,fen)
        prior=work.get(key)
        if prior:
            old,prev=prior
            assert old==cp,(key,old,cp)
            common=min(len(pv),len(prev))
            assert tuple(pv[:common])==tuple(prev[:common])
            if len(prev)>len(pv):return
        work[key]=(cp,tuple(pv))
    def basic(records,fixed):
        for role,row in records.items():
            add(row['fen'],'depth22',row.get('sideToMoveCp',row.get('cp')),row['pv'])
        for lim,r in fixed.items():
            for k,key,sign,action in [('usual','usualScore',1,None),('afterUsual','afterUsual',-1,None),
                                     ('changed','changedScore',1,'best'),('afterHabit','afterHabit',-1,'reply')]:
                add(records[k]['fen'],lim,sign*r[key],[r[action]] if action else [])
    for key in sorted(wanted):
        for line in evidence[key]:
            basic(line['depthSearch'],line['nodeChecks'])
            for r in line['otherSoundChecks'].values():
                add(r['fen'],'depth22',r['sideToMoveCp'],r['pv'])
    if (path/'probes.json').exists():
        for probe in read('probes'):
            if probe['card'] in wanted:basic(probe['depth22']['boards'],probe['nodeChecks'])
    if (path/'witnesses.json').exists():
        supplement=read('witnesses')
        for key in wanted:
            for row in supplement['cases'][key]:
                for entry in row['searches'].values():
                    for n,r in entry['probes'].items():add(entry['fen'],n,r['cp'],r['pv'])
        if 'italian-f6' in wanted:
            for row in supplement['italianPawnOffer']:
                for n,r in row['evaluations'].items():add(row['fen'],n,r['cp'],r['pv'])
    if '2000000' in limits:
        longrun=read('stress')
        for key in wanted:
            for row in longrun['tests'][key]:
                for test in row.values():
                    for pos in (test['source'],test['child']):
                        if pos is not None:
                            r=longrun['positions'][pos]
                            add(pos,'2000000',r['cp'],r['pv'])
    return work

def run(args):
    path=Path(args.directory).resolve()
    limits=args.budget or ['160000','850000','depth22']
    work=schedule(path,args.card,limits)
    counts=Counter(n for n,fen in work)
    status=dict(cards=sorted(args.card) or 'all',expectedSearches=dict(counts))
    if args.plan:
        print(json.dumps(status,indent=2))
        return 0
    if not args.engine:raise ValueError('Set OCC_SF or --engine to a Stockfish 17.1 executable.')
    engine_path=Path(args.engine).resolve()
    with engine_path.open('rb') as source:status['engineSha256']=hashlib.file_digest(source,'sha256').hexdigest()
    sf=chess.engine.SimpleEngine.popen_uci(str(engine_path),timeout=300)
    mismatches=[];exact=Counter()
    try:
        status['engine']=sf.id['name']
        for lim in sorted(counts):
            sf.configure({'Threads':1,'Hash':16 if lim=='depth22' else 8})
            budget=chess.engine.Limit(depth=22) if lim=='depth22' else chess.engine.Limit(nodes=int(lim))
            for n,fen in sorted(work):
                if lim!=n:continue
                expected,pv=work[n,fen]
                b=chess.Board(fen)
                assert b.is_valid()
                result=sf.analyse(b,budget,game=object())
                actual=result['score'].relative.score(mate_score=10000)
                line=tuple(m.uci() for m in result['pv'][:len(pv)])
                if actual!=expected or line!=pv:
                    mismatches.append(dict(fen=fen,budget=lim,expected=expected,actual=actual,expectedPv=pv,actualPv=line))
                else:exact[lim]+=1
    finally:sf.quit()
    status.update(exact=dict(exact),mismatches=mismatches)
    print(json.dumps(status,indent=2,allow_nan=False))
    return int(bool(mismatches))
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--directory',default='.')
    p.add_argument('--engine',default=os.getenv('OCC_SF'))
    p.add_argument('--card',action='append',default=[])
    p.add_argument('--budget',action='append',choices=['160000','850000','depth22','2000000'])
    p.add_argument('--plan',action='store_true')
    sys.exit(run(p.parse_args()))
