"""Verify the two-stage rook trial by legal move enumeration, without engine scores."""

from pathlib import Path
import chess, json

ROOT = "6k1/1b3pp1/p1r4p/P7/B1p1n3/4KN1P/1P4P1/3R4 b - - 1 34"
ROOK = chess.Piece(chess.ROOK, chess.WHITE)


def after(b, m):
    c = b.copy(stack=False)
    if isinstance(m, str):
        m = c.parse_uci(m)
    assert c.is_legal(m)
    c.push(m)
    return c


def inspect_setup(root, setup):
    b = after(root, setup)
    r1 = chess.Move.from_uci("d1d8")
    r2 = chess.Move.from_uci("a4c2")
    if r1 not in b.legal_moves or r2 not in b.legal_moves:
        return None
    direct = after(b, r1)
    takes = [direct.san(m) for m in direct.generate_legal_captures(to_mask=chess.BB_D8)]
    c = after(b, r2)
    checks = []
    for m in sorted(c.legal_moves, key=lambda t: t.uci()):
        if not c.gives_check(m):
            continue
        d = after(c, m)
        evasions = {}
        for w in sorted(d.legal_moves, key=lambda t: t.uci()):
            o = after(d, w)
            # Require the original d1 rook to remain there, with a legal capture.
            captures = []
            if o.piece_at(chess.D1) == ROOK and w.from_square != chess.D1:
                captures = [o.san(v) for v in o.generate_legal_captures(to_mask=chess.BB_D1)]
            evasions[d.san(w)] = captures
        checks.append(
            dict(
                move=c.san(m),
                uci=m.uci(),
                attacks_d1=bool(d.attackers(chess.BLACK, chess.D1)),
                evasions=evasions,
                forced=bool(evasions) and all(evasions.values()),
            )
        )
    return dict(
        setup=root.san(setup),
        uci=setup.uci(),
        captures_on_d8=takes,
        checks=checks,
        forced_on_d1=[x["move"] for x in checks if x["forced"]],
    )


def audit():
    p = chess.Board(ROOT)
    rows = [r for m in sorted(p.legal_moves, key=lambda t: t.uci()) if (r := inspect_setup(p, m))]
    a = next(z for z in rows if z["setup"] == "Re6")
    checks = {z["move"]: z for z in a["checks"]}
    assert len(checks) == 8 and a["forced_on_d1"] == ["Nc3+"]
    assert len(checks["Nc3+"]["evasions"]) == 6
    assert [m for m, takes in checks["Nf2+"]["evasions"].items() if not takes] == ["Kxf2"]
    assert next(z for z in rows if z["setup"] == "Rc8")["captures_on_d8"] == ["Rxd8"]
    return {
        "fen": ROOT,
        "legal_first_moves": p.legal_moves.count(),
        "both_legal": len(rows),
        "setups": rows,
    }


if __name__ == "__main__":
    r = audit()
    print("Legal first moves", r["legal_first_moves"], "both actions preserved", r["both_legal"])
    for z in r["setups"]:
        if z["captures_on_d8"] or z["forced_on_d1"]:
            print(
                z["setup"],
                "immediate capture on d8",
                z["captures_on_d8"],
                "forced capture on d1",
                z["forced_on_d1"],
            )
    Path(__file__).with_name("proof.json").write_text(json.dumps(r, indent=1) + "\n")
