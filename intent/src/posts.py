"""Find legal, quiet advanced knight landings, independent of the timing sample."""
import json, sys, collections
import chess
from plan import file_of, pawn_challenges, pawn_sources, quiet, relative_rank, sq


def opportunities(game):
    b = chess.Board()
    for row in game["moves"]:
        if b.is_game_over() or not row["candidates"]: break
        root = row["candidates"][0]["score"].get("cp")
        if root is not None and abs(root) <= 120 and b.ply() >= 8 and not b.is_check():
            for x in row["candidates"]:
                cp=x["score"].get("cp")
                if cp is None or root-cp>40: continue
                m=b.parse_uci(x["uci"])
                if b.piece_type_at(m.from_square)!=chess.KNIGHT or not quiet(b,m): continue
                target=m.to_square
                if relative_rank(target,b.turn) < 5 or not 1<=file_of(target)<=6: continue
                b.push(m)
                if b.is_game_over():
                    b.pop()
                    continue
                sources=pawn_sources(b,target,b.turn)
                direct=[s for s in sources if any(file_of(s)==file_of(t) for t in sources[s])]
                pushes=list(pawn_challenges(b,target))
                captures=[q for q in b.legal_moves if q.to_square==target]
                yield dict(history=" ".join(p.uci() for p in b.move_stack[:-1]),
                           move=m.uci(), root=root, score=cp, dest=sq(target),
                           piece_captures=[p.uci() for p in captures if b.piece_type_at(p.from_square)!=chess.PAWN],
                           direct=[sq(s) for s in direct], sources=[sq(s) for s in sources],
                           pushes=[p.uci() for p in pushes], support=bool(b.attackers(not b.turn,target)&b.pawns))
                b.pop()
        b.push_uci(row["uci"])


if __name__=="__main__":
    seen=set()
    stats=collections.Counter()
    for line in open(sys.argv[1]):
        for x in opportunities(json.loads(line)):
            k=x["history"],x["move"]
            if k in seen: continue
            seen.add(k)
            stats["all"]+=1
            stats["no push now"]+=not x["pushes"]
            stats["no direct"]+=not x["direct"]
            stats["certified"]+=not x["sources"]
            if x["dest"]=="d5":
                stats["d5"]+=1
                stats["d5 no push now"]+=not x["pushes"]
                stats["d5 no direct"]+=not x["direct"]
                stats["d5 certified"]+=not x["sources"]
            print(json.dumps(x,separators=(",",":")))
    print(stats,file=sys.stderr)
