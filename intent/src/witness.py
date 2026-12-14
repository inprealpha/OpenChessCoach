"""A legal cooperative route can refute a permanent claim, even if play is poor.

For a hostile pawn which could attack the post by a single diagonal capture,
try moving one friendly volunteer onto the capture square in up to three turns.
This bounded constructive search is incomplete by design. Only positive hits
carry any evidential weight, and they are not recommended play.
"""
from collections import Counter
from functools import lru_cache
import argparse, json, time

import chess

from bench import read
from plan import file_of, pawn_challenges, pawn_sources, relative_rank, replay, sq
from probe_posts import challenge_in_three


@lru_cache(maxsize=8192)
def next_steps(piece, color, src):
    """Empty-board relaxation. Pawn diagonals are allowed at every rank."""
    if piece==chess.PAWN:
        delta=8 if color else -8
        step=set(chess.SquareSet(chess.BB_PAWN_ATTACKS[color][src]))|{src+delta}
        if relative_rank(src,color)==2:step.add(src+2*delta)
        return frozenset(t for t in step if 8<=t<56)
    b=chess.Board(None)
    b.set_piece_at(src,chess.Piece(piece,color))
    return frozenset(b.attacks(src))


@lru_cache(maxsize=8192)
def reaches(piece,color,src,dst,n):
    if n==0:return src==dst
    return any(reaches(piece,color,t,dst,n-1) for t in next_steps(piece,color,src))


def path(b,post,hostile,dst,volunteer,n,remaining):
    """b is hostile to move. Search hostile, volunteer, ... , hostile pawn takes."""
    if remaining[0]<=0 or b.is_game_over():return None
    if not n:
        z=chess.Move(hostile,dst)
        if z in b.legal_moves and b.is_capture(z) and z in pawn_challenges(b,post):
            return [z]
        return None
    piece=b.piece_type_at(volunteer)
    color=not b.turn
    targets=chess.SquareSet(t for t in next_steps(piece,color,volunteer)
        if t!=hostile and t!=post and reaches(piece,color,t,dst,n-1))
    if not targets:return None
    replies=sorted(b.legal_moves,key=lambda m:(m.from_square!=dst,b.is_capture(m),m.uci()))
    for q in replies:
        if remaining[0]<=0:break
        if q.from_square==hostile or q.to_square in (post,volunteer):continue
        remaining[0]-=1
        b.push(q)
        try:
            if b.is_game_over():continue
            moves=list(b.generate_legal_moves(from_mask=chess.BB_SQUARES[volunteer],to_mask=int(targets)))
            for x in sorted(moves,key=lambda m:(not b.is_capture(m),m.uci())):
                b.push(x)
                try:
                    continuation=path(b,post,hostile,dst,x.to_square,n-1,remaining)
                    if continuation:return [q,x]+continuation
                finally:b.pop()
        finally:b.pop()
    return None


def via_capture(b,post,cap=384):
    """An optional, more targeted extension to the simple three-ply check."""
    sources=pawn_sources(b,post,b.turn)
    candidates=[(s,t) for s,targets in sources.items() for t in targets
        if file_of(s)!=file_of(t) and relative_rank(t,b.turn)-relative_rank(s,b.turn)==1]
    tested=0
    for n in (2,3):
        for piece in (chess.PAWN,chess.KNIGHT,chess.BISHOP,chess.ROOK,chess.QUEEN):
            for src in b.pieces(piece,not b.turn):
                if src==post:continue
                for hostile,dst in candidates:
                    if not reaches(piece,not b.turn,src,dst,n):continue
                    if tested>=4096:return {"uci":None,"tested":tested}
                    allowance=min(cap,4096-tested)
                    left=[allowance]
                    moves=path(b,post,hostile,dst,src,n,left)
                    tested+=allowance-left[0]
                    if moves:
                        return {"volunteer":sq(src),"piece":chess.piece_name(piece),
                                "uci":" ".join(m.uci() for m in moves),"tested":tested}
    return {"uci":None,"tested":tested}


def verify(b,post,line):
    """A successful route must be legal all the way and leave the occupant in place."""
    p=b.copy()
    steps=line.split()
    for s in steps[:-1]:
        assert not p.is_game_over()
        m=p.parse_uci(s)
        assert m and post not in (m.from_square,m.to_square)
        p.push(m)
    assert not p.is_game_over()
    assert p.parse_uci(steps[-1]) in pawn_challenges(p,post)
    return b.variation_san([chess.Move.from_uci(u) for u in steps])


def extend(b,post,challenge):
    """Finish the example with an actual capture if the same pawn can make it."""
    from probe_posts import cheap_order
    branch=b.copy()
    for step in challenge.split():branch.push_uci(step)
    source=branch.peek().to_square
    if source==post:return challenge
    if branch.is_game_over():return None
    for m in cheap_order(branch):
        if m.from_square==post or m.to_square==source:continue
        branch.push(m)
        try:
            if branch.is_game_over():continue
            moves=branch.generate_legal_moves(from_mask=chess.BB_SQUARES[source],to_mask=chess.BB_SQUARES[post])
            take=next(moves,None)
            if take:return challenge+" "+m.uci()+" "+take.uci()
        finally:branch.pop()


def check_immunity(b,post,color=None):
    """Independent empty-board walk. Grant every possible diagonal capture."""
    if color is None:color=b.turn
    seen=set()
    queue=set(b.pieces(chess.PAWN,color))
    while queue:
        s=queue.pop()
        seen.add(s)
        diagonals=set(chess.SquareSet(chess.BB_PAWN_ATTACKS[color][s]))
        if post in diagonals:return False
        queue.update(t for t in diagonals|{s+(8 if color else -8)} if t not in seen and 8<=t<56)
    return True


def check_capture(b,post,line):
    """Validate an untrusted route. Reject illegal, terminal and wrong-unit paths."""
    occupant=chess.Piece(chess.KNIGHT,not b.turn)
    if not line or b.piece_at(post)!=occupant:
        raise ValueError("A legal path to a posted opposing knight is required")
    moves=[]
    p=b.copy()
    for u in line.split():
        if p.is_game_over() or p.piece_at(post)!=occupant:
            raise ValueError("The knight must still stand on the square in a live position")
        m=p.parse_uci(u)
        if not m or m.from_square==post:
            raise ValueError("The knight must stay in place")
        moves.append(m)
        p.push(m)
    if not moves:raise ValueError("Need a capture")
    last=p.pop()
    if last.to_square!=post or p.piece_type_at(last.from_square)!=chess.PAWN or not p.is_capture(last):
        raise ValueError("The last move must be an opposing pawn taking the knight")
    return b.variation_san(moves)


def find(b,post):
    """The opponent is to move just after a knight was posted."""
    if b.piece_at(post)!=chess.Piece(chess.KNIGHT,not b.turn) or b.is_game_over():
        raise ValueError("A live position with a posted opposing knight is required")
    if not pawn_sources(b,post,b.turn):
        if not check_immunity(b,post):raise ValueError("Pawn proofs disagree")
        return {"status":"immune","scope":"No opposing pawn can ever attack this square as a pawn."}
    direct=sorted(pawn_challenges(b,post),key=lambda m:(m.to_square!=post,m.uci()))
    extra={}
    line=direct[0].uci() if direct else challenge_in_three(b,post)
    if not line:
        extra=via_capture(b,post)
        line=extra.pop("uci")
    if not line:return {"status":"unknown",**extra}
    result={"challenge":line,"challenge_line":verify(b,post,line),**extra}
    cap=extend(b,post,line)
    if not cap:return {"status":"challenge only",**result}
    return {"status":"capture","capture":cap,"capture_line":check_capture(b,post,cap),
            "scope":"Legal example only. Both sides may cooperate. This does not establish sound play.",
            **result}


def cases():
    for i,x in enumerate(read("posts.jsonl")):
        b=replay(x["history"])
        target=b.push_uci(x["move"]).to_square
        yield i,b,target


def validate(results):
    count=0
    items=list(cases())
    if len(items)!=len(results):raise ValueError("Incomplete results")
    for (i,b,post),r in zip(items,results):
        if i!=r["index"]:raise ValueError("Mismatched landing")
        if r["status"] not in ("immune","capture","challenge only","unknown"):
            raise ValueError("Unknown certificate type")
        if r["status"]=="immune":
            if not check_immunity(b,post):raise ValueError("Invalid immunity certificate")
        if r.get("challenge"):
            verify(b,post,r["challenge"])
        if r["status"]=="capture":
            if not r["capture"].startswith(r["challenge"]):
                raise ValueError("Capture and challenge describe different paths")
            check_capture(b,post,r["capture"])
            count+=len(r["capture"].split())
    return count


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    args=p.parse_args()
    if args.run:
        with open("witnesses.jsonl","w") as f:
            for i,b,t in cases():
                start=time.perf_counter()
                result=find(b,t)
                row={"index":i,**{k:v for k,v in result.items()
                    if k not in ("scope","challenge_line","capture_line")},"seconds":round(time.perf_counter()-start,6)}
                print(json.dumps(row,separators=(",",":")),file=f,flush=True)
    results=read("witnesses.jsonl")
    print("Legal capture plies",validate(results))
    print("Status",Counter(x["status"] for x in results))
    print("Volunteers",Counter(x["piece"] for x in results if "piece" in x))
    for category in ("challenge","capture"):
        print(category,"plies",Counter(len(x[category].split()) for x in results if category in x))
    times=sorted(x["seconds"] for x in results)
    print("Seconds median, 95th, total",times[len(times)//2],times[int(.95*len(times))],round(sum(times),2))
    print("Known example",results[81])


if __name__=="__main__":main()
