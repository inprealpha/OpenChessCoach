"""Optional independent engine check. The rules proof of each reply needs no engine."""

import sys
import chess, chess.engine
from positions import twin


def run(command):
    with chess.engine.SimpleEngine.popen_uci(command) as engine:
        print(engine.id)
        for queen in (True, False):
            b, m, c = twin(queen)
            print(b.fen(), b.san(m), "e7d6 legal?", c.is_legal(chess.Move.from_uci("e7d6")))
            for moves in (None, [m]):
                stats = engine.analyse(
                    b, chess.engine.Limit(nodes=30000), game=object(), root_moves=moves
                )
                print(
                    "restricted" if moves else "unrestricted",
                    stats["score"].white(),
                    b.variation_san(stats["pv"][:6]),
                    "nodes",
                    stats["nodes"],
                )


if __name__ == "__main__":
    run(sys.argv[1:] or ["stockfish"])
