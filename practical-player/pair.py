"""Check the composed positions or re-run Stockfish and Maia on them."""

from pathlib import Path
from hashlib import sha256
import argparse
import json
import math
import chess
import chess.engine
import chess.pgn

START = "r5k1/pp3ppp/2q4b/8/8/5N2/PP2QPPP/4R1K1 w - - 0 1"
# A cooperative construction, only to prove reachability from the initial board.
PROOF = (
    "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4 d5 exd5 c6 c4 cxd5 cxd5 Qxd5 "
    "Qd1 Qe6+ Be2 Bd6 O-O Ne7 Re1 O-O Nc3 Qg6 Bd3 Qf6 Bg5 Qxg5 Qc2 Bg4 "
    "Be2 Bxe2 Qxe2 Bf4 Rad1 Rfd8 Rxd8+ Rxd8 Qxe7 Ra8 Qe2 Qd5 Nb5 Bh6 "
    "Nd4 Qd7 Nf3 Qc6"
)
STEPS = {
    "": ("Nd4", "Ne5"),
    "Nd4": ("Qb6", "Qa4"),
    "Nd4 Qb6": ("Qe8+", "Nf5"),
    "Nd4 Qa4": ("Qe8+", "Nf5"),
}


def board(line, full=False):
    b = chess.Board() if full else chess.Board(START)
    for token in ((PROOF + " " if full else "") + line).split():
        assert not b.is_game_over()
        b.push_san(token)
    return b


def mate_one(b):
    for move in b.legal_moves:
        b.push(move)
        mate = b.is_checkmate()
        b.pop()
        if mate:
            return True
    return False


def force_within_two(b):
    # Enumerate all legal first moves and all replies. One escape refutes a claim.
    forced = []
    for move in list(b.legal_moves):
        b.push(move)
        works = not b.is_stalemate()
        for reply in list(b.legal_moves):
            b.push(reply)
            works = mate_one(b)
            b.pop()
            if not works:
                break
        b.pop()
        if works:
            forced.append(b.san(move))
    return sorted(forced)


def check():
    assert board("", True).fen().split()[:4] == START.split()[:4]
    for reply, square in [("Qb6", chess.B6), ("Qa4", chess.A4)]:
        b = board("Nd4 " + reply)
        assert b.is_valid() and not b.is_check()
        assert chess.D4 in b.attacks(square)
        assert (chess.E8 in b.attacks(square)) == (reply == "Qa4")
        assert force_within_two(b) == (["Qe8+"] if reply == "Qb6" else [])
    b = board("Nd4 Qb6 Qe8+")
    assert [b.san(m) for m in b.legal_moves] == ["Rxe8"]
    assert board("Nd4 Qb6 Qe8+ Rxe8 Rxe8#").is_checkmate()
    b = board("Nd4 Qa4 Qe8+ Rxe8 Rxe8+ Qxe8")
    assert b.is_valid() and b.queens == chess.BB_E8 and not b.rooks
    path = Path(__file__).with_name("two-queens.pgn")
    if path.exists():
        with path.open(encoding="utf-8") as f:
            games = []
            while True:
                g = chess.pgn.read_game(f)
                if not g:
                    break
                assert not g.errors
                games.append(g)
        assert len(games) == 3
        assert games[0].end().board().fen() == board("Nd4 Qb6").fen()
        assert games[1].end().board().fen() == board("Nd4 Qa4").fen()
        assert games[2].end().board().is_checkmate()


def policy(b, model, backend, full, start=START):
    state = backend.GameState(None if full else start, [m.uci() for m in b.move_stack])
    out = model.evaluate(state.as_input(model))[0]
    logits = out.p_raw(*state.policy_indices())
    high = max(logits)
    probs = [math.exp(z - high) for z in logits]
    return {b.san(b.parse_uci(u)): p / sum(probs) for u, p in zip(state.moves(), probs)}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stockfish", help="Path to Stockfish 17.1")
    p.add_argument("--nodes", type=int, default=450000)
    p.add_argument("--weights", help="Path to the original Maia-1500 pb.gz")
    args = p.parse_args()
    check()
    result = {"legal_checks": "passed"}
    if args.stockfish:
        with chess.engine.SimpleEngine.popen_uci(args.stockfish) as e:
            e.configure({"Threads": 1, "Hash": 8})
            result.update(engine=e.id, nodes=args.nodes, lines={})
            for line, options in STEPS.items():
                b = board(line)
                item = result["lines"][line or "start"] = {}
                for san in ("*",) + options:
                    t = e.analyse(
                        b,
                        chess.engine.Limit(nodes=args.nodes),
                        game=object(),
                        root_moves=None if san == "*" else [b.parse_san(san)],
                    )
                    item[san] = dict(
                        score=str(t["score"].white()),
                        depth=t["depth"],
                        line=b.variation_san(t["pv"][:8]),
                    )
    if args.weights:
        try:
            from lczero import backends
        except ImportError:
            import backends
        result["weights_sha256"] = sha256(Path(args.weights).read_bytes()).hexdigest()
        model = backends.Backend(backends.Weights(args.weights), "eigen")
        for full, tag in [
            (False, "maia_from_diagram"),
            (True, "maia_from_construction"),
        ]:
            result[tag] = {}
            for line, options in STEPS.items():
                ps = policy(board(line, full), model, backends, full)
                result[tag][line or "start"] = {k: round(ps[k], 6) for k in options}
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
