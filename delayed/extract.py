"""Build opportunities from the supplied pre-move boards and rankings.

Use only the observed move to determine outcomes, never eligibility. Renewing an
identical state after a different move order cannot create another test.
"""
from pathlib import Path
import hashlib, json, sys
import chess

DATA = Path(sys.argv[1] if __name__ == "__main__" and len(sys.argv)>1 else "../laboratory/grades.jsonl")
DIGEST = "3267d573a22f2fa0ae301d9fb6db79c0725010862969f7b57605714f4e9e40a4"
TYPES = ("recapture","check","piece")
def state(board):
    return ' '.join(board.fen(en_passant='legal').split()[:4])

def actions(board,move,prior_capture):
    return (bool(prior_capture == move.to_square and board.is_capture(move)),
            board.gives_check(move),
            board.piece_type_at(move.to_square) in (chess.KNIGHT,chess.BISHOP,chess.ROOK,chess.QUEEN) and board.is_capture(move))

def near(top,other,margin=40):
    if "cp" in top and "cp" in other:
        return other["cp"] >= top["cp"] - margin
    return other == top

def possible(board,prior_capture,candidates):
    # No access to the actual player's choice or subsequent moves.
    flags = {move.uci():actions(board,move,prior_capture) for move in board.legal_moves}
    if len(flags)<2: return None
    assert all(c["uci"] in flags for c in candidates)
    top=candidates[0]["score"]
    close=[flags[c["uci"]] for c in candidates if near(top,c["score"])]
    legal=[len(set(v))==2 for v in zip(*flags.values())]
    direction=[int(v[0]) if len(set(v))==1 and legal[i] else None for i,v in enumerate(zip(*close))]
    return dict(legal=legal,direction=direction),flags

def mate_one(board):
    # Board after the student's candidate. Any legal mate is conclusive.
    for move in board.generate_legal_moves():
        board.push(move)
        if board.is_checkmate():
            board.pop()
            return True
        board.pop()
    return False

def unsafe_choices(board):
    result={}
    for move in board.generate_legal_moves():
        board.push(move)
        # Game could already be over by an automatic draw.
        result[move.uci()]=False if board.is_seventyfive_moves() or board.is_fivefold_repetition() else mate_one(board)
        board.pop()
    return result

def extract(game,seen,include_mate=True):
    rows=[]
    seen_game=set()
    b=chess.Board()
    capture=None
    for i,m in enumerate(game['moves']):
        assert m['ply']==i+1 and b.fen(en_passant='legal').split()[:3]==m['fenBefore'].split()[:3]
        assert (m['side']=='white')==b.turn
        key=state(b)
        fresh=key not in seen
        seen.add(key)
        first=key not in seen_game
        seen_game.add(key)
        if i>=8 and m['side']==game['side']:
            result=possible(b,capture,m['candidates'])
            if result is not None:
                before,flags=result
                risk=unsafe_choices(b) if include_mate and fresh else {}
                assert not risk or risk.keys()==flags.keys()
                # Eligibility is now frozen. Only now score what was played.
                played=m['uci']
                mate_chance=len(set(risk.values()))==2
                blunder=mate_chance and risk[played]
                punishment=blunder and i+1<len(game["moves"]) and game["moves"][i+1]["san"].endswith("#")
                rows.append(dict(ply=i+1,fresh=fresh,first=first,**before,chosen=flags[played],loss=m['winLoss'],
                                 mate=mate_chance,allowed=blunder,punished=punishment,
                                 previously_checked=b.is_check()))
        move=b.parse_uci(m['uci'])
        capture=move.to_square if b.is_capture(move) else None
        b.push(move)
    return dict(who=game['player'],g=game['game']+1,split=game['split'],t=game['stamp'],rows=rows)

if __name__=='__main__':
    assert hashlib.sha256(DATA.read_bytes()).hexdigest()==DIGEST
    seen={}
    due={}
    disjoint=set()
    splits={}
    with open('events.jsonl','w') as out, DATA.open() as src:
        for i,line in enumerate(src):
            game=json.loads(line)
            p=game['player']
            assert game['id'] not in disjoint
            disjoint.add(game['id'])
            assert splits.setdefault(p,game['split'])==game['split']
            g,t=due.get(p,(0,0))
            assert game['game']==g and game['stamp']>t
            due[p]=(g+1,game['stamp'])
            print(json.dumps(extract(game,seen.setdefault(p,set())),separators=(',',':')),file=out,flush=True)
            if not i%48: print(i,flush=True)
    assert len(due)==48 and all(n==12 for n,t in due.values())
