"""Check the anonymous puzzle and every branch in the illustrative game."""
import gzip
import json
from pathlib import Path
import chess
import chess.pgn

base = Path(__file__).resolve().parent
game = chess.pgn.read_game((base.parent / "case.pgn").open())
assert not game.errors
source = json.load(gzip.open(base / "cases.json.gz"))
main = [m.uci() for m in game.mainline_moves()]
assert any(fen == game.board().fen() and line.split() == main[:4] and "fork" in tags.split()
           for fen, line, tags, _ in source)


def legal(node):
    b = node.board()
    leaves = 0
    if not node.variations:
        return 1
    for branch in node.variations:
        assert b.is_legal(branch.move)
        leaves += legal(branch)
    return leaves


assert legal(game) == 4
fork = game.variations[0].variations[0]
assert {v.move for v in fork.variations} == set(fork.board().legal_moves)
for line in fork.variations:
    captured = line.variations[0].board()
    assert not captured.pieces(chess.QUEEN, chess.WHITE)
    equalized = line.variations[0].variations[0].board()
    assert not equalized.pieces(chess.KNIGHT, chess.BLACK)
    assert equalized.pieces(chess.QUEEN, chess.BLACK)
print("Four legal lines, three exhaustive king replies, source match")
