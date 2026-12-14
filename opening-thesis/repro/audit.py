"""Reconstruct every recorded board and check every displayed cue against the underlying legal moves."""
import csv,json,sys,math
from pathlib import Path
from collections import Counter
import chess

def describe(b,seq):
    pos=b.copy(stack=False);names=[]
    for m in seq:
        move=chess.Move.from_uci(m)
        assert pos.is_legal(move)
        names.append(pos.san(move));pos.push(move)
    return names

def check_scores(proof,d):
    rows=proof['depthSearch']
    assert proof['checks']['allPassed']
    def chance(cp):return math.tanh(min(1000,max(-1000,cp))*.00368208/2)
    for key,src,dst,move in [
        ('usual','usual','afterUsual',d['habit']),
        ('changed','changed','afterHabit',d['habit']),
        ('adjustment','changed','afterAdjustment',d['adjustment']),
        ('counter','afterHabit','afterCounter',d['counter']),
        ('openingA','parent','usual',d['usualReply']),
        ('openingB','parent','changed',d['changedReply'])
    ]:
        before=rows[src]['sideToMoveCp'];result=-rows[dst]['sideToMoveCp']
        best=rows[src]['pv'][0]==move
        lost=0. if best else max(0.,chance(before)-chance(result))
        assert proof['checks'][key]==dict(gap=before-result,top=best,loss=round(lost,5))
        if key in ('usual','adjustment'):
            assert result>-120 and lost<.09
        if key=='changed':assert lost>.10
        if key=='counter':assert lost<.05
def step(b,m):
    a=chess.Move.from_uci(m); assert b.is_legal(a),(b.fen(),m)
    b.push(a)
def advance(b,seq):
    x=b.copy(stack=False)
    for m in seq:step(x,m)
    return x
def attacked(b,side,s):return b.is_attacked_by(side,chess.parse_square(s))
def ace(b,source,target):
    return bool(b.attacks_mask(chess.parse_square(source))&chess.BB_SQUARES[chess.parse_square(target)])
def geometry(key,d,z):
    g=z['usual'];b=z['changed'];h=z['afterHabit'];a=z['afterAdjustment'];r=z['afterCounter'];m=d['habit']
    attacked_square=chess.Move.from_uci(m).to_square
    assert board_side(g)==board_side(b)
    assert h.turn!=b.turn and a.turn!=b.turn and r.turn==b.turn
    assert h.is_capture(chess.Move.from_uci(d['counter'])) or d['pressure']=='tempo'
    if d['pressure']=='tempo':
        pawn=chess.Move.from_uci(d['counter']).to_square
        assert r.attacks_mask(pawn)&chess.BB_SQUARES[attacked_square]
    if key=='italian-f6':
        knight=b if d['changedReply']=='g8f6' else g
        bishop=b if knight is g else g
        assert not ace(knight,'d8','g5') and ace(bishop,'d8','g5') and ace(knight,'f6','e4')
        assert not attacked(bishop,chess.BLACK,'e4')
        assert len(advance(knight,['f3g5']).attackers(chess.WHITE,chess.F7))==2
        assert ace(advance(bishop,['c2c3']),'c3','d4')
    if key=='open-game-knight':
        f=b if d['changedReply']=='g8f6' else g
        c=b if f is g else g
        assert ace(c,'c6','e5') and ace(f,'f6','e4') and not attacked(f,chess.BLACK,'e5')
        assert ace(advance(c,['f1c4']),'c4','f7')
    if key=='e-pawn-squares':
        f=b if d['changedReply']=='g8f6' else g
        c=b if f is g else g
        assert ace(f,'f6','e4') and ace(c,'d6','e5') and ace(advance(f,['e4e5']),'e5','f6')
    if key=='queens-pawn-diagonal':
        f=b if d['changedReply']=='g8f6' else g
        c=b if f is g else g
        assert not ace(f,'d8','g5') and ace(c,'d8','g5') and ace(f,'f6','e4')
        assert ace(advance(f,['c1g5']),'g5','f6')
    if key=='french-pawn-step':
        pos=b if d['changedReply']=='d7d6' else g
        opp=b if pos is g else g
        assert ace(pos,'d6','e5') and ace(opp,'d5','e4')
        if m=='e4e5':
            last=advance(h,d['example']['afterHabit'])
            assert last.king(chess.WHITE)==chess.D1 and not last.has_castling_rights(chess.WHITE)
    if key=='two-knights-fork':
        nc=b if d['changedReply']=='b1c3' else g
        ng=b if nc is g else g
        assert ace(ng,'g5','f7') and ace(ng,'c4','f7') and ace(nc,'c3','d5')
        form=advance(nc,['f6e4','c3e4','d7d5'])
        assert ace(form,'d5','c4') and ace(form,'d5','e4')
        stopped=advance(ng,['d7d5'])
        assert not ace(stopped,'c4','f7') and ace(stopped,'d5','c4')
    if key=='four-knights-fork':
        bc=b if d['changedReply']=='f8c5' else g
        nf=b if bc is g else g
        first=advance(bc,['f3e5','c6e5','d2d4'])
        second=advance(nf,['f3e5','c6e5','d2d4'])
        assert ace(first,'d4','e5') and ace(first,'d4','c5')
        assert first.piece_type_at(chess.C5)==chess.BISHOP and second.piece_type_at(chess.C5) is None
    if key in ('bishop-against-e6','bishop-against-c6'):
        sq='e6' if key.endswith('e6') else 'c6'
        assert ace(b,sq,'d5') and ace(advance(h,d['example']['afterHabit']),'d5','c4')
    if key=='scandinavian-knight':assert not ace(h,'f3','e4') and ace(r,'e4','f3')
    if key=='sicilian-d-pawn':assert ace(r,'d5','c6')
    if key=='queen-on-d8':assert not ace(b,'g5','d8') and ace(h,'g5','d8') and a.piece_type_at(chess.E7)==chess.PAWN
    if key=='bishop-on-c5':assert ace(b,'c3','d4') and ace(r,'d4','c5')
    if key=='sicilian-g7':assert ace(h,'d4','g7') and not ace(a,'d4','g7')
    if key=='sicilian-d4':assert ace(h,'e5','d4') and ace(h,'c6','d4')
    if key=='bishop-and-e5':assert ace(h,'f3','e5') and ace(a,'c6','e5')
def board_side(b):return 'white' if b.turn==chess.WHITE else 'black'
def check_fixed(nodes):
    assert set(nodes)=={'160000','850000'}
    for t in nodes.values():
        assert t['usualGap']==t['usualScore']-t['afterUsual']
        assert t['changedGap']==t['changedScore']-t['afterHabit']
        assert t['usualGap']<=45 and t['changedGap']>=65 and t['alternativeGap']<=45 and t['counterGap']<=15

def check_probes(probes,cards,counts):
    by_key={c['key']:c for c in cards}
    for probe in probes:
        card=by_key[probe['card']]
        assert card['prefix']+[probe['changedReply']]==probe['position']
        stem=advance(chess.Board(),card['prefix'])
        assert all(probe['changedReply'] not in [d['usualReply'],d['changedReply']] for d in card['directions'])
        m=probe['pressureMove'];a=probe['adjustment'];p=probe['counter']
        assert probe['comparison']==[m,a]
        direction=next(d for d in card['directions'] if d['habit']==m)
        g=advance(stem,[direction['usualReply']]);x=advance(stem,[probe['changedReply']])
        h=advance(x,[m]); b={'parent':stem,'usual':g,'changed':x,'afterUsual':advance(g,[m]),'afterHabit':h,
                             'afterAdjustment':advance(x,[a]),'afterCounter':advance(h,[p])}
        assert h.is_capture(chess.Move.from_uci(p))
        assert board_side(x)==card['side'] and x.fullmove_number==card['turn']
        if card['key']=='italian-f6':assert ace(x,'d8','g5')
        if card['key']=='open-game-knight':assert ace(x,'d6','e5')
        records=probe['depth22']['boards']
        assert set(b)==set(records)
        for key,rec in records.items():
            assert b[key].fen()==rec['fen'] and rec['depth']==22
            advance(b[key],rec['pv'])
            counts['probeSearches']+=1
        for move in probe['otherSound']:
            advance(x,[move]);assert move==records['changed']['pv'][0]
        assert p==records['afterHabit']['pv'][0]
        adjusted={key:dict(**rec,sideToMoveCp=rec['cp']) for key,rec in records.items()}
        check_scores(dict(depthSearch=adjusted,checks=probe['depth22']['checks']),
                     dict(habit=m,adjustment=a,counter=p,usualReply=direction['usualReply'],changedReply=probe['changedReply']))
        check_fixed(probe['nodeChecks'])
        counts['probes']+=1

def audit(out,save=True):
    cards=json.loads((out/'deck.json').read_text())['cards']
    checks=json.loads((out/'proofs.json').read_text())['cases'];counts=Counter()
    assert set(checks)=={c['key'] for c in cards}
    assert len(set(checks))==len(cards)
    for card in cards:
        counts['cards']+=1;counts['twoWay']+=int(len(card['directions'])==2)
        stem=advance(chess.Board(),card['prefix']);key=card['key']
        assert len(card['directions']) in (1,2)
        if len(card['directions'])==2:
            left,right=card['directions']
            for f,g in ((left,right),(right,left)):
                assert f['habit']==g['adjustment'] and f['usualReply']==g['changedReply']
        if 'sharedAlternative' in card:
            assert len(card['directions'])==2
            assert all(card['sharedAlternative'] in t['otherSound'] for t in card['directions'])
            counts['sharedAlternatives']+=1
        for d,v in zip(card['directions'],checks[key],strict=True):
            counts['directions']+=1
            g=advance(stem,[d['usualReply']]);x=advance(stem,[d['changedReply']])
            assert board_side(x)==card['side'] and x.fullmove_number==card['turn'] and 2<=x.fullmove_number<=5
            h=advance(x,[d['habit']]);a=advance(x,[d['adjustment']])
            allpos={'parent':stem,'usual':g,'changed':x,'afterUsual':advance(g,[d['habit']]),'afterHabit':h,'afterAdjustment':a,'afterCounter':advance(h,[d['counter']])}
            assert d['usualReply']!=d['changedReply']
            assert d['habit']!=d['adjustment']
            assert d['habit'] not in d['otherSound'] and d['adjustment'] not in d['otherSound']
            assert len(d['otherSound'])==len(set(d['otherSound']))
            assert v['usualSan']==describe(chess.Board(),card['prefix']+[d['usualReply'],d['habit']])
            assert v['changedSan']==describe(chess.Board(),card['prefix']+[d['changedReply'],d['habit'],d['counter']])
            assert v['adjustedSan']==describe(chess.Board(),card['prefix']+[d['changedReply'],d['adjustment']])
            assert set(v['depthSearch'])==set(allpos)
            for candidate in d['otherSound']:
                pos=advance(x,[candidate])
                if v['depthSearch']['changed']['pv'][0]!=candidate:
                    extra=v['otherSoundChecks'][candidate]
                    assert pos.fen()==extra['fen'] and extra['depth']==22
                    assert set(extra['nodeGaps'])=={'160000','850000'}
                    assert extra['loss']<.09 and max(extra['nodeGaps'].values())<=45
                    def chance(cp):return math.tanh(min(1000,max(-1000,cp))*.00368208/2)
                    base=v['depthSearch']['changed']['sideToMoveCp']
                    assert extra['loss']==round(max(0.,chance(base)-chance(-extra['sideToMoveCp'])),6)
                    assert -extra['sideToMoveCp']>-120
                    assert extra['san']==describe(pos,extra['pv'])
                    counts['alternateChecks']+=1
                counts['otherSound']+=1
            for counter in d.get('otherCounters',[]):
                assert v['depthSearch']['afterHabit']['pv'][0]==counter
                advance(h,[counter])
                counts['otherCounters']+=1
            for k,z in v['depthSearch'].items():
                b=allpos[k]
                assert b.fen()==z['fen'] and z['depth']==22
                assert describe(b,z['pv'])==z['san']
                counts['checkedSearches']+=1
                counts['checkedPvPlies']+=len(z['pv'])
            for k,seq in d.get('example',{}).items():
                assert seq==v['depthSearch'][k]['pv'][:len(seq)]
                advance(allpos[k],seq)
                counts['extraLines']+=1
            check_scores(v,d)
            raw=d['counts']
            assert raw['parent']>=raw['usual']>=raw['usualMove']>=0
            assert raw['parent']>=raw['changed']>=raw['changedMove']>=raw['observedReply']>=0
            check_fixed(v['nodeChecks'])
            geometry(key,d,allpos)
    if (out/'probes.json').exists():check_probes(json.loads((out/'probes.json').read_text()),cards,counts)
    print('checked',dict(counts),flush=True)
    if save:(out/'audit.json').write_text(json.dumps(dict(counts),indent=2)+'\n')
def matrix_report(out):
    from cross import reciprocal_choices,catalog
    first=json.load(open('cross-160000.json'));second=json.load(open('cross-850000.json'))
    sw=reciprocal_choices(catalog())
    assert first.keys()==second.keys()==sw.keys()
    with (out/'switches.csv').open('w',newline='') as f:
        writer=csv.writer(f);writer.writerow(['screen','stem_san','reply_a','reply_b','move_a_uci','move_b_uci','move_a_counter_san','move_b_counter_san','pass_160k','pass_850k','pass_both','gap_A_after_a','gap_A_after_b','gap_B_after_b','gap_B_after_a'])
        for k,(a,b) in sw.items():
            u=first[k]['passes'];v=second[k]['passes'];aa,bb=second[k]['lines']
            writer.writerow(['pair-'+k,' '.join(a['stem']),a['g'],a['x'],a['mm'],b['mm'],a['p'],b['p'],u,v,u and v,aa['safe'],aa['bad'],bb['safe'],bb['bad']])
    res=dict(total=len(sw),first=sum(t['passes'] for t in first.values()),second=sum(t['passes'] for t in second.values()),
             both=sum(first[k]['passes'] and second[k]['passes'] for k in sw))
    (out/'switch-summary.json').write_text(json.dumps(res,indent=2)+'\n')
    print('switches',res)
if __name__=='__main__':
    if '--verify-dir' in sys.argv:
        audit(Path(sys.argv[sys.argv.index('--verify-dir')+1]),False)
        raise SystemExit(0)
    root=Path('pilot') if '--pilot' in sys.argv else Path('release')
    audit(root)
    if '--pilot' not in sys.argv:matrix_report(root)
