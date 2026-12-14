"""Optional regeneration of 8-frame model inputs. No past or future player identity is fed to the policy."""

import json
from pathlib import Path
import chess
from positions import twin, after


def index(m, turn):
    flip = 0 if turn else 56
    if m.promotion:
        return (
            4096
            + (m.from_square % 8) * 32
            + (m.to_square % 8) * 4
            + "qrbn".index(chess.piece_symbol(m.promotion))
        )
    return (m.from_square ^ flip) * 64 + (m.to_square ^ flip)


def vector(row):
    b = chess.Board(row["startFen"])
    history = [b]
    for uci in row["moves"]:
        assert (move := chess.Move.from_uci(uci)) in b.legal_moves
        b = after(b, move)
        history.append(b)
    assert len(history) == 8
    tokens = []
    for h, x in enumerate(history):
        for sq, piece in x.piece_map().items():
            tokens.append(
                (sq if x.turn else sq ^ 56) * 97
                + 12 * h
                + int(piece.color != x.turn) * 6
                + piece.piece_type
                - 1
            )
    assert 0 <= max(tokens) < 64 * 97
    legal = {m.uci(): index(m, b.turn) for m in b.legal_moves}
    assert len(set(legal.values())) == len(legal) and row["actual"] in legal
    kept = {k: v for k, v in row.items() if k not in ("startFen", "moves", "recaptures", "actual")}
    return dict(
        meta=kept,
        tokens=tokens,
        legal=list(legal.values()),
        targets=[legal[u] for u in row["recaptures"]],
        y=int(row["actual"] in row["recaptures"]),
    )


if __name__ == "__main__":
    rows = json.loads(Path("requests.json").read_text())
    results = [vector(r) for r in rows]
    for queen in (True, False):
        b, m, c = twin(queen)
        tail = [b.pop().uci() for _ in range(7)][::-1]
        results.append(
            vector(
                dict(
                    startFen=b.fen(),
                    moves=tail,
                    actual=m.uci(),
                    recaptures=[m.uci()],
                    twin="Qe2" if queen else "Bd3",
                )
            )
        )
    Path("vectors.json").write_text(json.dumps(results, separators=(",", ":")) + "\n")
