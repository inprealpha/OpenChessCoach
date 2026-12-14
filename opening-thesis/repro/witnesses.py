"""Explicit successor searches after counters and alternatives. These supplementary checks do not select cards."""
from pathlib import Path
import chess,json
from engine import Engine,after
from certify import Depth
from audit import advance,describe
def material(b):
    pieces={1:1,2:3,3:3,4:5,5:9}
    return {name:sum(v*len(b.pieces(piece,side)) for piece,v in pieces.items())
            for name,side in [('white',chess.WHITE),('black',chess.BLACK)]}
def run():
    deck=json.load(open('release/deck.json'))['cards']
    proofs=json.load(open('release/proofs.json'))['cases']
    results={};gambit=[]
    with Engine() as sf,Depth(22,True) as d22:
        def evidence(x,probe):
            score,pv,depth,*_=probe(x)
            return dict(cp=score,pv=pv,san=describe(x,pv),depth=depth)
        probes={'160000':lambda x:sf.analyse(x,160000),'850000':lambda x:sf.analyse(x,850000),'depth22':d22.analyse}
        for c in deck:
            name=c['key'];results[name]=[]
            for d,z in zip(c['directions'],proofs[name],strict=True):
                records=z['depthSearch']
                b=chess.Board(records['changed']['fen'])
                m=d['habit'];a=d['adjustment'];p=d['counter']
                h=after(b,m);r=after(h,p)
                assert r.fen()==records['afterCounter']['fen']
                points={'changed':b,'afterHabit':h,'afterCounter':r,'afterAdjustment':after(b,a)}
                for x in d['otherSound']:points['choice_'+x]=after(b,x)
                for x in d.get('otherCounters',[]):points['reply_'+x]=after(h,x)
                branches={key:dict(fen=board.fen(),probes={n:evidence(board,fun) for n,fun in probes.items()}) for key,board in points.items()}
                checks={}
                for n in probes:
                    state={k:v['probes'][n] for k,v in branches.items()}
                    base=state['changed']['cp'];played=-state['afterHabit']['cp'];retained=state['afterCounter']['cp']
                    adjusted=-state['afterAdjustment']['cp']
                    checked={mv:base+state['choice_'+mv]['cp'] for mv in d['otherSound']}
                    replies={mv:base-state['reply_'+mv]['cp'] for mv in d.get('otherCounters',[])}
                    checks[n]=dict(rawAfterMove=base-played,rawAfterCounter=base-retained,rawAdjustment=base-adjusted,
                                    rawOtherSound=checked,rawOtherCounters=replies)
                print(name,m,*[(x['rawAfterCounter'],x['rawAdjustment'],max(x['rawOtherSound'].values(),default=0)) for x in checks.values()],flush=True)
                results[name].append(dict(habit=m,checks=checks,searches=branches))
                if name=='italian-f6' and m=='c2c3':
                    line=d['example']['afterHabit']
                    assert describe(h,line)==['Nxe4','Bd5','Nf6','Bxc6','dxc6','Nxe5']
                    for i in range(len(line)+1):
                        v=advance(h,line[:i])
                        result=dict(san=describe(h,line[:i]),fen=v.fen(),material=material(v),
                                    whitePawns=len(v.pieces(chess.PAWN,chess.WHITE)),blackPawns=len(v.pieces(chess.PAWN,chess.BLACK)),
                                    evaluations={n:evidence(v,fun) for n,fun in probes.items()})
                        gambit.append(result)
                    assert gambit[1]['whitePawns']+1==gambit[1]['blackPawns']
                    assert gambit[-1]['whitePawns']==gambit[-1]['blackPawns']==7
                    assert gambit[-1]['material']['white']==gambit[-1]['material']['black']
    body=dict(engine='Stockfish 17.1',convention='Scores in cp from the side to move. All gaps independently measured after the named move, including top choices. Positive means less favorable to the learner.',cases=results,italianPawnOffer=gambit)
    Path('witnesses.json').write_text(json.dumps(body,allow_nan=False,separators=(',',':'))+'\n')
if __name__=='__main__':run()
