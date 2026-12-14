"""Illustration of changing the user's question after a real quiet decision."""
from __future__ import annotations

import argparse, json

import chess

from demo import render
from bench import record_path
from plan import Engine, Goal, partitions, sq
from report import table


KEY="case-0051"
PREFIX="e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 h3 g6 Be3 Bg7 Qd2 Nbd7 O-O-O b5 a3 Bb7 f3 Rc8"
DEFENSES=("Nb6","O-O","h5","Nc5","Qc7","d5")
GOALS=[Goal("develop",chess.F1,chess.E2,chess.BISHOP),Goal("advance",chess.G2,chess.G4,chess.PAWN)]


def position(line=""):
    b=chess.Board()
    for move in (PREFIX+" "+line).split():b.push_san(move)
    return b


def logic():
    b=position()
    if record_path("cases.jsonl").is_file():
        assert table("cases.jsonl")[KEY]["history"]==" ".join(m.uci() for m in b.move_stack)
    else:
        diagram=table("diagram-cases.jsonl")[KEY]["history"]
        assert (diagram["board"],diagram["plies"])==(b.fen(),b.ply())
    result={}
    for move in ("g4","Be2","Bd3","Nce2","Nde2"):
        b=position("Rg1 Nb6 "+move)
        helpers=[sq(s) for s in b.attackers(chess.WHITE,chess.G4)]
        b.push_san("Nc4")
        assert b.piece_at(chess.D2)==chess.Piece(chess.QUEEN,chess.WHITE)
        assert b.piece_at(chess.E3)==chess.Piece(chess.BISHOP,chess.WHITE)
        assert {chess.D2,chess.E3}<=set(b.attacks(chess.C4))
        result[move]={"g4_protected_by":helpers,
                      "responses_taking_c4":[b.san(m) for m in b.generate_legal_moves(to_mask=chess.BB_C4)]}
    position("Rg1 Nb6 g4 Nc4 Bxc4 Rxc4")
    return result


def scorebook():
    return [
        ("",("Rg1","Be2")),("Rg1",DEFENSES),
        ("Rg1 Nb6",("g4","Be2","Nce2","Nde2")),
        ("Rg1 Nb6 g4",("Nc4",)),
        ("Rg1 Nb6 g4 Nc4",("Bxc4",)),
        ("Rg1 Nb6 Nce2",("Nc4",)),("Rg1 Nb6 Nde2",("Nc4",)),
    ]


def measure(n,engine):
    rows={}
    for path,tests in scorebook():
        b=position(path)
        rows[path]={}
        for m in ("free",)+tests:
            choices=[b.parse_san(m)] if m!="free" else None
            rows[path][m]=engine.search(b,n,moves=choices,pvlen=9)[0]
    responses={}
    for m in DEFENSES:
        b=position("Rg1 "+m)
        scores={}
        for sig,choices in partitions(b,GOALS).items():
            assert not all(sig)
            label="bishop" if sig[0] else ("g4" if sig[1] else "other")
            scores[label]=engine.search(b,n,moves=choices,pvlen=9)[0]
        responses[m]=scores
    return dict(nodes=n,roots=rows,groups=responses)


def show(row):
    print("Nodes",row["nodes"])
    for path,scores in row["roots"].items():
        b=position(path)
        print("After",path or "11...Rc8")
        for m,v in scores.items():
            cp,san,d=render(b,v)
            print(" ",m,cp if b.turn else -cp,san)
    for move,results in row["groups"].items():
        b=position("Rg1 "+move)
        print("After 12.Rg1",move)
        for name,result in results.items():
            cp,san,d=render(b,result)
            print(" ",name,cp,san)


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--logic",action="store_true")
    p.add_argument("--run",action="store_true")
    a=p.parse_args()
    print(json.dumps(logic(),indent=2))
    if a.run:
        e=Engine()
        try:
            with open('tempo.jsonl','w') as f:
                for n in (65536,524288):
                    row=measure(n,e)
                    print(json.dumps(row,separators=(",",":")),file=f,flush=True)
                    show(row)
        finally:e.close()
    elif not a.logic:
        for line in open(record_path('tempo.jsonl')):show(json.loads(line))
