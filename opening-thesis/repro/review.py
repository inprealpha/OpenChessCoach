"""Check the supplemental successor positions and fixed-budget stress test without an engine."""
from pathlib import Path
from collections import Counter
import sys,json,chess
from audit import describe,advance

def parsed(out,name):
    return json.loads((out/(name+'.json')).read_text())

def inspect(out):
    cards=parsed(out,'deck')['cards'];canonical=parsed(out,'proofs')['cases']
    extra=parsed(out,'witnesses');stress=parsed(out,'stress')
    tests=stress['tests'];positions=stress['positions']
    assert set(canonical)==set(extra['cases'])==set(tests)
    assert stress['nodes']==2000000 and stress['threads']==1
    def replay(b,proof):
        assert b.is_valid() and describe(b,proof['pv'])==proof['san']
        assert isinstance(proof['cp'],int) and proof['depth']>0
    for pos,proof in positions.items():replay(chess.Board(pos),proof)
    gaps={'160000':[],'850000':[],'depth22':[]}
    flags=[];roots=set();confirmed=0;depth_hits=0;checked=Counter()
    for c in cards:
        key=c['key']
        for d,main,z,t in zip(c['directions'],canonical[key],extra['cases'][key],tests[key],strict=True):
            m=d['habit'];p=d['counter'];a=d['adjustment']
            assert m==z['habit']
            x=advance(chess.Board(),c['prefix']+[d['changedReply']])
            g=advance(chess.Board(),c['prefix']+[d['usualReply']])
            h=advance(x,[m]);r=advance(h,[p]);b=advance(x,[a])
            rows={'changed':x,'afterHabit':h,'afterCounter':r,'afterAdjustment':b}
            for mv in d['otherSound']:rows['choice_'+mv]=advance(x,[mv])
            for mv in d.get('otherCounters',[]):rows['reply_'+mv]=advance(h,[mv])
            assert set(rows)==set(z['searches'])
            for role,pos in rows.items():
                data=z['searches'][role]
                assert data['fen']==pos.fen() and set(data['probes'])==set(gaps)
                for n,record in data['probes'].items():
                    replay(pos,record)
                    if n=='depth22':
                        assert record['depth']==22
                        if role in main['depthSearch']:
                            primary=main['depthSearch'][role]
                            assert record['cp']==primary['sideToMoveCp'] and record['pv']==primary['pv']
                depth_hits+=1
            for n in gaps:
                v={role:data['probes'][n]['cp'] for role,data in z['searches'].items()}
                q=z['checks'][n]
                assert q['rawAfterCounter']==v['changed']-v['afterCounter']
                assert q['rawAfterMove']==v['changed']+v['afterHabit']
                assert q['rawAdjustment']==v['changed']+v['afterAdjustment']
                assert q['rawOtherSound']=={mv:v['changed']+v['choice_'+mv] for mv in d['otherSound']}
                assert q['rawOtherCounters']=={mv:v['changed']-v['reply_'+mv] for mv in d.get('otherCounters',[])}
                gaps[n].append((q['rawAfterCounter'],q['rawAdjustment'],max(q['rawOtherSound'].values(),default=-999)))
            for category,expected,move in [('habit',x,m),('counter',h,p),('usual',g,m),('adjustment',x,a)]:
                if category not in t:
                    assert category in ('usual','adjustment')
                    continue
                checked[category]+=1
                result=t[category]
                fen=expected.fen();roots.add(fen)
                assert result['source']==fen and result['move']==move
                best=positions[fen]['pv'][0]==move
                assert result['top']==best
                raw=None
                if result['child'] is not None:
                    child=advance(expected,[move]).fen()
                    assert result['child']==child;roots.add(child)
                    raw=positions[fen]['cp']+positions[child]['cp']
                else:assert category=='counter' and best
                assert result['rawGap']==raw and result['gap']==(0 if best else raw)
                if category=='habit':passed=result['gap']>=65
                elif category=='counter':passed=result['gap']<=15
                else:passed=result['gap']<=45
                if not passed:flags.append(dict(card=key,habit=m,measure=category,gap=result['gap']))
            confirmed+=1
    assert set(positions)==roots
    sequence=next(d['example']['afterHabit'] for c in cards if c['key']=='italian-f6' for d in c['directions'] if d['habit']=='c2c3')
    g=extra['italianPawnOffer']
    seed=chess.Board(canonical['italian-f6'][0]['depthSearch']['afterHabit']['fen'])
    assert len(g)==len(sequence)+1
    for j,row in enumerate(g):
        b=advance(seed,sequence[:j])
        assert row['fen']==b.fen() and row['san']==describe(seed,sequence[:j])
        for record in row['evaluations'].values():replay(b,record)
        for name,side in [('white',chess.WHITE),('black',chess.BLACK)]:
            assert row[name+'Pawns']==len(b.pieces(chess.PAWN,side))
            assert row['material'][name]==sum(value*len(b.pieces(piece,side)) for piece,value in enumerate([0,1,3,3,5,9]) if piece)
    assert g[1]['whitePawns']==7 and g[1]['blackPawns']==8
    assert g[-1]['whitePawns']==g[-1]['blackPawns']==7
    assert g[-1]['material']['white']==g[-1]['material']['black']
    bounds={n:dict(minRawGapAfterCounter=min(v[0] for v in values),maxRawAdjustmentGap=max(v[1] for v in values),
                   maxRawAlternativeGap=max(v[2] for v in values)) for n,values in gaps.items()}
    return dict(checkedDirections=confirmed,checkedWitnessBoards=depth_hits,uniqueStressFens=len(roots),gambitBoards=len(g),
                explicitScoreBounds=bounds,stressMeasures=dict(checked),stressThresholdCrossings=flags)
if __name__=='__main__':
    mode='--verify-dir' in sys.argv
    out=Path(sys.argv[sys.argv.index('--verify-dir')+1]) if mode else Path('release')
    data=inspect(out)
    print(json.dumps(data,indent=2))
    if mode:assert parsed(out,'review')==data
    else:(out/'review.json').write_text(json.dumps(data,indent=2)+'\n')
