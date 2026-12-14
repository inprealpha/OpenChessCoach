"""Check the composed follow-up. Both queen moves attack the rook on d3."""

from pathlib import Path
import argparse
import json
import chess
import chess.engine
import chess.pgn
from pair import policy

START = "6k1/pp3p2/7q/6p1/8/1P1RP2P/P4PPN/6K1 w - - 0 1"
PROOF = (
    "d4 d5 c4 e5 dxe5 d4 Nf3 Nc6 Nxd4 Nxd4 Qxd4 c5 Qxc5 Be7 Qd4 Qxd4 "
    "e3 Qxe5 Be2 Qc7 O-O Nf6 Rd1 O-O Nd2 Bc5 Nf1 Bg4 Bxg4 Nxg4 h3 Nh2 "
    "Nxh2 Rfd8 Rxd8+ Rxd8 b3 Rd1+ Nf1 Rxc1 Rxc1 Ba3 Rd1 Qxc4 Nh2 Bd6 "
    "Rxd6 h6 Rxh6 g5 Rd6 Qe6 Rd3 Qh6"
)
LINES = {
    "": ("Ng4", "Rd2"),
    "Ng4": ("Qa6", "Qh7"),
    "Ng4 Qa6": ("Rd2", "Rd8+", "Nf6+"),
    "Ng4 Qh7": ("Rd2", "Rd8+", "Nf6+"),
}


def board(line, full=False):
    b = chess.Board() if full else chess.Board(START)
    for token in ((PROOF + " " if full else "") + line).split():
        assert not b.is_game_over()
        b.push_san(token)
    return b


def check():
    assert board("", True).fen().split()[:4] == START.split()[:4]
    for reply, sq in [("Qa6", chess.A6), ("Qh7", chess.H7)]:
        b = board("Ng4 " + reply)
        assert b.is_valid() and not b.is_check() and chess.D3 in b.attacks(sq)
        b.push_san("Nf6+")
        assert b.is_check()
        if reply == "Qa6":
            assert b.parse_san("Qxf6") in b.legal_moves
        else:
            assert b.legal_moves.count() == 3
            for m in list(b.legal_moves):
                assert b.piece_type_at(m.from_square) == chess.KING
                b.push(m)
                assert b.parse_san("Nxh7") in b.legal_moves
                b.pop()
    with Path(__file__).with_name("fork-study.pgn").open(encoding="utf8") as f:
        games = [chess.pgn.read_game(f) for _ in range(3)]
        assert all(g and not g.errors for g in games)
        for g, line in zip(games, ("Ng4 Qa6", "Ng4 Qh7", "Ng4 Qa6 Rd2")):
            assert g.end().board().fen() == board(line).fen()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stockfish")
    parser.add_argument("--weights")
    parser.add_argument("--nodes", type=int, default=450000)
    args = parser.parse_args()
    check()
    out = {"legal_checks": "passed"}
    if args.stockfish:
        with chess.engine.SimpleEngine.popen_uci(args.stockfish) as e:
            e.configure({"Threads": 1, "Hash": 8})
            out.update(engine=e.id, nodes=args.nodes, lines={})
            for line, opts in LINES.items():
                b = board(line)
                result = out["lines"][line or "start"] = {}
                options = {"*": None, **{x: [b.parse_san(x)] for x in opts}}
                if line.startswith("Ng4 "):
                    for rook, label in [(True, "rook"), (False, "other")]:
                        options[label] = [
                            m
                            for m in b.legal_moves
                            if (m.from_square == chess.D3) == rook
                        ]
                for name, moves in options.items():
                    t = e.analyse(
                        b,
                        chess.engine.Limit(nodes=args.nodes),
                        game=object(),
                        root_moves=moves,
                    )
                    result[name] = dict(
                        score=str(t["score"].white()),
                        depth=t["depth"],
                        line=b.variation_san(t["pv"][:8]),
                    )
    if args.weights:
        try:
            from lczero import backends
        except ImportError:
            import backends
        model = backends.Backend(backends.Weights(args.weights), "eigen")
        for full, tag in [
            (False, "maia_from_diagram"),
            (True, "maia_from_construction"),
        ]:
            out[tag] = {}
            for line, opts in LINES.items():
                p = policy(board(line, full), model, backends, full, start=START)
                out[tag][line or "start"] = {x: round(p[x], 6) for x in opts}
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
