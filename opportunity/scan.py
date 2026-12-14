"""One legal-move pair at a time. Require python-chess 1.11.2."""
from collections import Counter
from time import perf_counter
import csv,json,sys,hashlib
import chess

def mate_replies(b):
    # Check is a necessary condition. Include discovered, castling, EP and promotions.
    k = b.king(not b.turn)
    if k is None or b.halfmove_clock >= 150 or b.is_insufficient_material() or (b.halfmove_clock >= 16 and b.is_repetition(5)):
        return []
    out=[]
    sliders=((chess.BB_RANK_ATTACKS[k][0]|chess.BB_FILE_ATTACKS[k][0])&(b.rooks|b.queens)) | (chess.BB_DIAG_ATTACKS[k][0]&(b.bishops|b.queens))
    possible=0
    for s in chess.scan_forward(sliders&b.occupied_co[b.turn]):
        possible |= chess.between(s,k)
    rook=chess.BB_RANK_ATTACKS[k][0]|chess.BB_FILE_ATTACKS[k][0]
    bishop=chess.BB_DIAG_ATTACKS[k][0]
    reach=[0,chess.BB_PAWN_ATTACKS[not b.turn][k],chess.BB_KNIGHT_ATTACKS[k],bishop,rook,bishop|rook,0]
    for q in b.generate_legal_moves():
        if not ((chess.BB_SQUARES[q.to_square]&reach[q.promotion or b.piece_type_at(q.from_square)]) or (possible&chess.BB_SQUARES[q.from_square]) or q.to_square==b.ep_square or b.is_castling(q)):
            continue
        b.push(q)
        if b.is_checkmate(): out.append(q.uci())
        b.pop()
    return out

def matrix(b):
    out={}
    for m in b.generate_legal_moves():
        b.push(m)
        out[m.uci()]=mate_replies(b)
        b.pop()
    return out

def run(corpus,limit):
    start=perf_counter()
    seen=set()
    total=Counter()
    for game in csv.DictReader(open(corpus)):
        if not all(1000<=int(game[c+'_rating'])<1800 for c in ('white','black')): continue
        key=hashlib.sha256(game['moves'].encode()).digest()
        if key in seen: continue
        if len(seen)>=limit: break
        seen.add(key)
        i=len(seen)
        b=chess.Board()
        for j,x in enumerate(game['moves'].split()):
            try: move=b.parse_san(x)
            except ValueError:
                total['parse_fail']+=1
                break
            if b.is_game_over(): break
            r=matrix(b)
            total['positions']+=1
            total['choices']+=len(r)
            actual=move.uci()
            if any(r.values()):
                print(json.dumps(dict(i=i,j=j,b=b.fen(),a=actual,m={m:q for m,q in r.items() if q},n=len(r))),flush=True)
                total['any']+=1
                if r[actual]: total['played']+=1
            b.push(move)
        if i%10==0: print(i,round(perf_counter()-start,2),total,file=sys.stderr,flush=True)
    print('done',len(seen),round(perf_counter()-start,2),total,file=sys.stderr)
if __name__=='__main__': run(sys.argv[1],int(sys.argv[2]))
