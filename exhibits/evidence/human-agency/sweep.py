"""Stress a seemingly compelling variation by adding one piece to an empty square."""
import json
from collections import Counter
import chess
from geometry import ROOT, board, examine, rescue


def played(start, san):
    b = start.copy()
    try:
        for move in san.split():
            b.push_san(move)
    except ValueError:
        return None
    return b


def sweep():
    illustrative = "Qxa7 Bxa7 Rxa7 Re1 Kh2"
    stats, example = Counter(), None
    for color in chess.COLORS:
        for kind in range(chess.PAWN, chess.QUEEN + 1):
            for sq in chess.SQUARES:
                b = board(ROOT)
                if b.piece_at(sq):
                    continue
                b.set_piece_at(sq, chess.Piece(kind, color))
                if not b.is_valid():
                    continue
                stats["valid_one_piece_additions"] += 1
                direct = played(b, "Rxa7 Re1")
                if direct is None or not direct.is_checkmate():
                    continue
                stats["original_mate_still_holds"] += 1
                if played(b, illustrative) is None:
                    continue
                stats["also_full_illustration_legal"] += 1
                # Deliberately separate from the solver. Replay all opponent replies.
                p = played(b, "Qxa7")
                wins = []
                for move in list(p.legal_moves):
                    p.push(move)
                    if p.is_checkmate():
                        wins.append(move.uci())
                    p.pop()
                if not wins:
                    continue
                stats["yet_queen_first_allows_mate"] += 1
                fix = rescue(b, "Rxa7")
                verdict = examine(b, illustrative)
                if fix is None and verdict.kind == "deviation" and verdict.ply == 2:
                    stats["rejected_with_correct_fork"] += 1
                if not example:
                    example = dict(fen=b.fen(), moves=wins, verification=verdict.text)
    return dict(counts=stats, example=example,
                caveat="Synthetic board perturbations. Validity is structural. No game-frequency inference.")


if __name__ == "__main__":
    print(json.dumps(sweep(), indent=2))
