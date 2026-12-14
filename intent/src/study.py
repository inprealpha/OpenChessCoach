"""Exact lesson predicates and sensitivity of the selected teaching lines."""
from __future__ import annotations

import argparse, json

import chess

from demo import GOALS, TARGET, board, render
from bench import record_path
from plan import Engine, partitions, sq


def lesson():
    """Identify legal continuations which serve different plans after ...Nf6."""
    b=board("e5","Nd5 Nf6")
    masks=partitions(b,GOALS.values())
    strict=sum(len(ms) for m,ms in masks.items() if m[0])
    recover=sum(len(ms) for m,ms in masks.items() if m[1])
    save=[]
    dual=[]
    for m in list(b.legal_moves):
        txt=b.san(m)
        b.push(m)
        same=b.piece_at(TARGET)==chess.Piece(chess.KNIGHT,chess.WHITE)
        if same and len(b.attackers(chess.WHITE,TARGET)&b.pawns)>=2:
            dual.append(txt)
        thrust=chess.Move(chess.B5,chess.B4)
        if thrust in b.legal_moves:
            b.push(thrust)
            if chess.Move(chess.A3,chess.C2) in b.legal_moves:
                save.append(txt)
            b.pop()
        b.pop()
    b.push_san("c4")
    details={}
    for m in list(b.legal_moves):
        txt=b.san(m)
        b.push(m)
        guards=b.attackers(chess.WHITE,TARGET)&b.pawns
        assert guards
        if m.to_square==TARGET:
            recaptures={}
            for x in list(b.generate_legal_moves(to_mask=chess.BB_D5)):
                method=b.san(x)
                b.push(x)
                recaptures[method]={
                    "attacks_Nc6":chess.C6 in b.attacks(TARGET) and b.piece_at(chess.C6)==chess.Piece(chess.KNIGHT,chess.BLACK),
                    "pawn_support":[sq(s) for s in b.attackers(chess.WHITE,TARGET)&b.pawns],
                }
                b.pop()
            details[txt]=recaptures
        elif len(guards)<2:
            details[txt]=dict(remaining_pawn_support=[sq(s) for s in guards])
        b.pop()
    return dict(white_moves=sum(map(len,masks.values())),strict=strict,recapture=recover,
                a3_c2_after_b4=sorted(save),dual_support=dual,black_replies=b.legal_moves.count(),
                changed_support=details)


def scorebook():
    return [
        ("e5","",["Nd5"]),("e6","",["Nd5"]),("b6","",["Nd5"]),("g6","",["Nd5"]),
        ("e5","Nd5",["Nf6","Be6","Nge7","f5"]),
        ("e6","Nd5",["exd5"]),("b6","Nd5",["e6"]),("g6","Nd5",["e6"]),
        ("e5","Nd5 Nf6",["c4","c3","Bg5","Bd3","Nxf6+"]),
        ("e5","Nd5 Nf6 Bg5",["Nxd5","Qa5+","Be7","b4"]),
        ("e5","Nd5 Nf6 Bg5 Nxd5",["Bxd8","exd5"]),
        ("e5","Nd5 Nf6 Bg5 Qa5+",["Bd2"]),
        ("e5","Nd5 Nf6 Bg5 Qa5+ Bd2",["Nxd5","Qa4"]),
        ("e5","Nd5 Nf6 c4",["b4","Nxd5","bxc4","Nxe4"]),
        ("e5","Nd5 Nf6 c4 Nxd5",["exd5","cxd5","Qxd5"]),
        ("e5","Nd5 Nf6 c4 b4",["Nc2","Nxf6+"]),
    ]


def measure(nodes,changes=None):
    e=Engine()
    try:
        for change,path,roots in scorebook():
            if changes and change not in changes:continue
            b=board(change,path)
            summaries={}
            for answer in ["free"]+roots:
                rms=None if answer=="free" else [b.parse_san(answer)]
                summaries[answer]=e.search(b,nodes,moves=rms,pvlen=11)[0]
            yield dict(nodes=nodes,change=change,path=path,scores=summaries)
    finally:
        e.close()


def show(record):
    b=board(record['change'],record['path'])
    print(record['nodes'],"5..."+record['change'],record['path'])
    for name,x in record['scores'].items():
        cp,san,depth=render(b,x)
        print(" ",name,cp if b.turn else -cp,"White cp",depth,"ply",san)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run",action="store_true")
    parser.add_argument("--logic",action="store_true")
    parser.add_argument("--out",default="study.jsonl")
    parser.add_argument("--changes",help="Optionally restrict the fifth move, comma-separated")
    a=parser.parse_args()
    print(json.dumps(lesson(),indent=2))
    if a.run:
        with open(a.out,"w") as f:
            for n in (65536,262144,1048576):
                for row in measure(n,a.changes.split(",") if a.changes else None):
                    print(json.dumps(row,separators=(",",":")),file=f,flush=True)
                    show(row)
    elif not a.logic:
        for row in open(record_path(a.out)):show(json.loads(row))
