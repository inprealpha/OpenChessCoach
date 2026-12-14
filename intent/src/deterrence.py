"""Legal capture and economically attractive capture are separate questions."""
from __future__ import annotations

import argparse, json

import chess

from demo import TARGET, board, render
from bench import record_path
from plan import Engine


def collect(n):
    e=Engine()
    result={}
    b=board("e5","Nd5 Nf6")
    try:
        for x in list(b.legal_moves):
            b.push(x)
            try:
                take,decline=[],[]
                for q in b.legal_moves:
                    same=b.piece_at(TARGET)==chess.Piece(chess.KNIGHT,chess.WHITE)
                    (take if same and q.to_square==TARGET else decline).append(q)
                def run(moves):
                    return e.search(b,n,moves= moves,pvlen=8)[0] if moves else None
                result[x.uci()]=dict(held=x.from_square!=TARGET,capture=run(take),other=run(decline))
            finally:
                b.pop()
    finally:
        e.close()
    return dict(nodes=n,answers=result)


def analyze(record):
    b=board("e5","Nd5 Nf6")
    rows=record["answers"]
    assert set(rows)=={m.uci() for m in b.legal_moves}
    entries={}
    for u,v in rows.items():
        m=b.parse_uci(u)
        name=b.san(m)
        b.push(m)
        assert (m.from_square!=TARGET)==v["held"]
        assert bool(v["capture"])==bool(v["held"] and list(b.generate_legal_moves(to_mask=chess.BB_D5)))
        lines={k:(render(b,v[k]) if v[k] else None) for k in ("capture","other")}
        for k,x in lines.items():
            if x:
                q=b.parse_uci(v[k][1].split()[0])
                assert ((q.to_square==TARGET and v["held"])==(k=="capture"))
        scores={k:-x[0] for k,x in lines.items() if x}
        assert scores
        best=min(scores.values())
        tax=(scores["capture"]-best) if v["held"] and "capture" in scores else None
        entries[name]={"best":best,"tax":tax,"lines":lines,"held":v["held"]}
        b.pop()
    peak=max(x["best"] for x in entries.values())
    for item in entries.values():
        item["proposal_cost"]=peak-item["best"]
    return entries


def show(record):
    xs=analyze(record)
    print("Nodes",record["nodes"],"best",max(item["best"] for item in xs.values()))
    print("Holds, no capture, expensive capture and within 50 for White",
          sum(x["held"] for x in xs.values()),
          sum(x["held"] and x["tax"] is None for x in xs.values()),
          sum(x["tax"] is not None and x["tax"]>=50 and x["proposal_cost"]<=50 for x in xs.values()))
    for move in ["c4","c3","Bg5","Bd3","Be2","Nxf6+"]:
        print(move,xs[move])


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true")
    a=p.parse_args()
    if a.run:
        with open("deterrence.jsonl","w") as f:
            for n in (8192,65536):
                x=collect(n)
                print(json.dumps(x,separators=(",",":")),file=f,flush=True)
                show(x)
    else:
        for row in open(record_path("deterrence.jsonl")):show(json.loads(row))
