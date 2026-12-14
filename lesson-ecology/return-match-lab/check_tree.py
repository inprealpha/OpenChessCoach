"""Exhaustively replay the compiled graph, including all legal White underpromotions."""
import chess as c,chess.syzygy,json,collections,pathlib,sys
T=c.syzygy.open_tablebase('tables')
def result(b):
 z=T.probe_wdl(b)
 assert z in (-2,0,2)
 return z//2*(1 if b.turn else -1)
G=json.load(open('tree.json'))
D=G['tree'];seen={};report=collections.Counter()
def stop(b):
 if b.is_checkmate(): return 'mate'
 if b.is_stalemate(): return 'stale'
 if b.is_insufficient_material():return 'insufficient'
 return None
def verify(b,i,n):
 assert b.turn and not stop(b) and b.is_valid()
 if i in seen:
    assert seen[i]==(b.board_fen(),n)
    return
 seen[i]=(b.board_fen(),n)
 legal={m.uci() for m in b.legal_moves}
 assert set(m[0] for m in D[i])==legal
 assert len(legal)==len(D[i])
 for row in D[i]:
    u,s,v=row[:3]
    assert b.san(c.Move.from_uci(u))==s
    b.push_uci(u)
    assert result(b)==v and b.is_valid()
    report['white_edges']+=1
    if len(u)>4:report['promotions_'+u[4]]+=1
    if stop(b):
        assert len(row)==4 and stop(b)==row[3]
        report[stop(b)]+=1
    elif n==1:
        assert len(row)==3
        report['horizon']+=1
    else:
        assert len(row)==6
        assert b.san(c.Move.from_uci(row[3]))==row[4]
        b.push_uci(row[3]);report['black_edges']+=1
        assert result(b)==v and b.is_valid()
        if stop(b):
            assert stop(b)==row[5]
            report[stop(b)]+=1
        else:
            verify(b,row[5],n-1)
        b.pop()
    b.pop()
for key,pair in G['bank'].items():
 for side in 'DW':
    i=pair[side]
    b=c.Board(i['fen'])
    assert abs(sum(r[2] for r in i['reply'])-1)<1e-9 and result(b)==1
    assert {r[0] for r in i['reply']}=={m.uci() for m in b.legal_moves}
    for u,s,p,j in i['reply']:
        assert b.san(c.Move.from_uci(u))==s
        b.push_uci(u)
        assert result(b)==1
        if u==i['offer']:
            take=next(r for r in D[j] if r[0]==i['trade'])
            assert take[2]==(1 if side=='W' else 0)
            assert take[3]==i['kx']
            assert (sum(r[2]==1 for r in D[j])==1 if side=='W' else True)
        verify(b,j,3);b.pop()
        report['sampled_starts']+=1
    if 'early' in i:
        for z in ['focus','quiet']:
            verify(c.Board(i['early']['fen']),i['early'][z],3)
            report['earlier_starts']+=1
    if 'bare' in i:
        verify(c.Board(i['kpk']+' w - - 0 1'),i['bare'],3)
        report['conversion_starts']+=1
assert len(seen)==len(D)
report['unique_decision_nodes']=len(seen)
print(json.dumps(report,indent=2))
