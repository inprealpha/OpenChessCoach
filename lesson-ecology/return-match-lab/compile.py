"""Compile a tiny local game tree. Only generic, synthetic five-piece positions are used."""
import chess as c, chess.syzygy, json, time, collections, sys
from pairfinder import T,val
from show import pos
X={int(k):v for k,v in json.load(open("contrasts.json")).items()}
L=json.load(open("inputs.json"))
Y=json.load(open("maia.json"))
A=json.load(open("early.json"))
roots=[427,2083,712,1173,1688,1120]
zero=time.time()
C=collections.Counter()
ROOT={}
TREE=[]
memo={}
def v(b):
    value=val(b)
    C["WDL"+str(value)]+=1
    return (value//2 if abs(value)==2 else 0)
def hasmate(b):
    for candidate in b.legal_moves:
        if b.gives_check(candidate):
            b.push(candidate)
            mate=b.is_checkmate()
            b.pop()
            if mate:return True
    return False
def choose(b):
    """Black is exact on WDL. Preserve material and push the opposing king back within a tie."""
    best=None
    q=b.pieces(c.PAWN,c.WHITE)
    p=next(iter(q)) if q else None
    for m in b.legal_moves:
        material=[0,1,3,3,5,9,0][b.piece_type_at(m.to_square) or 0]
        b.push(m)
        w=v(b)
        check=b.is_check()
        tropism=0 if not p else 8-c.square_distance(b.king(c.BLACK),p)
        block=int(p!=None and (b.king(c.BLACK)==p+8 or b.king(c.BLACK)==p+16))
        risk=max(([0,1,3,3,5,9,0][b.piece_type_at(z.to_square) or 0] for z in b.generate_legal_captures()),default=0)
        key=(-w, -int(w==1 and hasmate(b)), material-risk, material, int(check), block, tropism, -abs(c.square_file(m.to_square)-3.5), m.uci())
        if best is None or key>best[0]: best=(key,m)
        b.pop()
    assert best is not None
    return best[1]
def tree(b,h=3,special=None):
    assert b.turn
    key=(b.board_fen(),h,special)
    if key in memo:return memo[key]
    node=[]
    idx=memo[key]=len(TREE);TREE.append(node)
    for m in b.legal_moves:
        u=m.uci()
        notation=b.san(m)
        b.push(m)
        value=v(b)
        row=[u,notation,value]
        C['edges']+=1
        terminal=b.is_checkmate() or b.is_stalemate() or b.is_insufficient_material()
        if terminal:
            row.append('mate' if b.is_checkmate() else ('stale' if b.is_stalemate() else 'insufficient'))
        elif h>1:
            if special and u=='b1b8':
                reply=c.Move.from_uci(special)
                assert b.is_legal(reply)
            else:
                reply=choose(b)
            rSan=b.san(reply)
            b.push(reply)
            assert v(b)==value
            nxt=tree(b,h-1) if not (b.is_checkmate() or b.is_stalemate() or b.is_insufficient_material()) else ('mate' if b.is_checkmate() else 'stale' if b.is_stalemate() else 'insufficient')
            row += [reply.uci(),rSan,nxt]
            b.pop()
        b.pop()
        node.append(row)
    return idx
for root in roots:
 x=X[root]
 data=dict(p=x["p"],wkD=x["wkD"],wkW=x["wkW"],br=x["br"],wr=x["wr"],D={},W={})
 for mode in ('D','W'):
    b=pos(x,mode,x['pre'][0])
    inp=next(i for i in L if i['mode']==mode and i['id']==root)
    P=Y[inp['1300_0']]
    assert set(P)==set(m.uci() for m in b.legal_moves)
    trade=inp['trade']; offer=inp['offer']; kx=inp['kx']
    t=b.copy(); t.push_uci(offer)
    wins=[t.san(c.Move.from_uci(k)) for k in inp["wins"]]
    ts=t.san(c.Move.from_uci(trade))
    t.push_uci(trade); kxs=t.san(c.Move.from_uci(kx)); t.push_uci(kx)
    completions=[t.san(c.Move.from_uci(k)) for k in inp["winKPK"]]
    item=dict(fen=b.fen(),offer=offer,trade=trade,kx=kx,tradeSAN=ts,kxSAN=kxs,kpk=t.board_fen(),wins=wins,completion=completions,reply=[])
    for u,prob in P.items():
        m=c.Move.from_uci(u)
        san=b.san(m)
        b.push(m)
        assert v(b)==1
        index=tree(b)
        item['reply'].append([u,san,prob,index])
        b.pop()
    if mode=='W': item['bare']=tree(t)
    if root==427:
        t=pos(dict(x,wr="b1"),mode)
        t.remove_piece_at(c.D8)
        t.set_piece_at(c.D7,c.Piece(c.ROOK,c.BLACK))
        assert t.is_valid()
        item['early']={'fen':t.fen(),'routeP':A[(0 if mode=='D' else 14)+1]['d7d8'],'focus':tree(t,3,'d7d8'),'quiet':tree(t,3,'e8f7')}
    data[mode]=item
    print(root,mode,len(TREE),C,round(time.time()-zero,2),file=sys.stderr,flush=True)
 ROOT[str(root)]=data
json.dump({'bank':ROOT,'tree':TREE},open('tree.json','w'),separators=(',',':'))
