"""How rare are the exact two mechanisms in the selected d5 example?"""
import argparse, json
from collections import Counter, defaultdict

import chess

from bench import AUDIT, read
from exchange import consequences
from plan import Engine, quiet, replay


def effects(b,target):
    """Find alternatives against the same defense and same potential capture."""
    rows=defaultdict(lambda:[set(),set()])
    for q in list(b.legal_moves):
        if not quiet(b,q):continue
        defender=b.turn
        b.push(q)
        try:
            attackers=b.attackers(defender,target)&(b.knights|b.bishops)
            if not attackers:continue
            for m in list(b.legal_moves):
                if m.from_square==target or not quiet(b,m):continue
                b.push(m)
                try:
                    captures=list(b.generate_legal_moves(from_mask=int(attackers),to_mask=chess.BB_SQUARES[target]))
                    for z in captures:
                        facts=consequences(b,z)
                        pair=rows[(q.uci(),z.uci())]
                        if any(t["victim"]["piece"] in ("rook","queen") for t in
                               facts["other_captures_through_vacated_square"]):
                            pair[0].add(m.uci())
                        for r in facts["recaptures"]:
                            pawn=b.piece_type_at(chess.Move.from_uci(r["uci"]).from_square)==chess.PAWN
                            if pawn and r["supporting_pawns"] and any(
                                    t["piece"]!="pawn" for t in r["geometric_attacks"]):
                                pair[1].add(m.uci())
                finally:
                    b.pop()
        finally:
            b.pop()
    return rows


def candidate_pairs():
    counts=Counter()
    found=[]
    for i,(x,st) in enumerate(zip(read("posts.jsonl"),read("structural.jsonl"))):
        if not x["support"] or st["now_capture"]:continue
        counts["eligible"]+=1
        b=replay(x["history"])
        target=b.push_uci(x["move"]).to_square
        paths=effects(b,target)
        counts["capture after at least one quiet answer"]+=bool(paths)
        counts["opened line to queen or rook"]+=any(pin for pin,retake in paths.values())
        counts["supported pawn recapture with attack"]+=any(retake for pin,retake in paths.values())
        pairs=[(q,z,sorted(pin-retake),sorted(retake-pin)) for (q,z),(pin,retake) in paths.items() if pin-retake and retake-pin]
        counts["contrasting pair"]+=bool(pairs)
        for q,z,pins,retakes in pairs:
            for pin in pins:
                for retake in retakes:
                    found.append(dict(index=i,reply=q,capture=z,pin=pin,retake=retake))
    print(dict(counts))
    return found


def recover(x):
    post=read('posts.jsonl')[x["index"]]
    b=replay(post["history"])
    b.push_uci(post["move"])
    return b


def evaluate(x,e):
    b=recover(x)
    out={"test":x}
    def probe(m=None):
        moves=[b.parse_uci(m)] if m else None
        return e.search(b,AUDIT,moves=moves,pvlen=5)[0]
    out["before_reply"]=[probe(),probe(x["reply"])]
    b.push_uci(x["reply"])
    out["before_choice"]=[probe(),probe(x["pin"]),probe(x["retake"])]
    for mode in ("pin","retake"):
        b.push_uci(x[mode])
        out[mode]=[probe(),probe(x["capture"])]
        b.pop()
    return out


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    p.add_argument("--logic",action="store_true")
    args=p.parse_args()
    pairs=candidate_pairs()
    if args.logic:return
    path="exchange-check.jsonl"
    if args.run:
        e=Engine()
        try:
            with open(path,"w") as f:
                for case in pairs:
                    print(json.dumps(evaluate(case,e),separators=(",",":")),file=f,flush=True)
        finally:e.close()
    results=read(path)
    assert [r["test"] for r in results]==pairs
    passed=0
    for z in results:
        def gap(key,j=1):
            return z[key][0][0]-z[key][j][0]
        branch=[gap("before_reply"),gap("before_choice"),gap("before_choice",2)]
        passed+=max(branch)<=50
        print(z["test"],"defense and player gaps",branch,"capture gaps",gap("pin"),gap("retake"))
    print("Within 50 cp in all three choices",passed,"of",len(pairs))


if __name__=="__main__":main()
