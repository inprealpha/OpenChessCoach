"""Verify the lesson answers, availability of unseen boards and probability arithmetic."""
from collections import Counter
from decimal import Decimal
from itertools import product
import chess


def verify_lesson():
    for king, expected in [('6K1', ('Ra8#', [])), ('5K2', ('Ra8+', ['Kh7']))]:
        board = chess.Board(f'6k1/8/{king}/8/8/8/8/R7 w - - 0 1')
        assert board.is_valid()
        rook = board.parse_uci('a1a8')
        san = board.san(rook)
        board.push(rook)
        replies = [board.san(m) for m in board.legal_moves]
        assert board.is_check() and (san, replies) == expected
        print(san, *replies)


def canonical(squares):
    """Keep piece identity fixed under all eight symmetries."""
    def transform(square, vertical, horizontal, swap):
        x, y = chess.square_file(square), chess.square_rank(square)
        if swap:
            x, y = y, x
        return chess.square(7 - x if vertical else x, 7 - y if horizontal else y)

    return min(tuple(transform(s, *action) for s in squares)
               for action in product([False, True], repeat=3))


def verify_supply():
    seen = {canonical((chess.G8, k, chess.A8)) for k in (chess.F6, chess.G6)}
    counts = Counter()
    for bk, wk, wr in product(range(chess.A8, chess.H8 + 1),
                              range(chess.A6, chess.H6 + 1),
                              range(chess.A8, chess.H8 + 1)):
        key = canonical((bk, wk, wr))
        if key in seen or wr == bk:
            continue
        # Require a legal preceding rook move that delivers check.
        b = chess.Board.empty()
        for square, symbol in [(bk, 'k'), (wk, 'K'), (wr - 8, 'R')]:
            b.set_piece_at(square, chess.Piece.from_symbol(symbol))
        move = chess.Move(wr - 8, wr)
        if not b.is_valid() or move not in b.legal_moves:
            continue
        b.push(move)
        replies = list(b.legal_moves)
        if not b.is_check() or len(replies) > 1 or any(b.is_capture(m) for m in replies):
            continue
        seen.add(key)
        location = 'corner' if bk in (chess.A8, chess.H8) else 'edge'
        counts[location, 'escape' if replies else 'mate'] += 1
    for kind in ('escape', 'mate'):
        # Each block takes two edge starts and one corner per outcome.
        # Reserve at least one additional edge start of each kind for practice.
        assert counts['edge', kind] >= 5 and counts['corner', kind] >= 2
    print('Distinct candidate boards', dict(counts))


def verify_probabilities():
    for weights, expected in [('.40 .35 .15 .10', '.25'), ('.40 .05 .35 .20', '.55')]:
        p = list(map(Decimal, weights.split()))
        assert sum(p) == 1 and p[0] == max(p) == Decimal('.40')
        assert sum(p[2:]) == Decimal(expected)
        print('Probability on failing moves', sum(p[2:]))
    known, covered = Decimal('.12'), Decimal('.80')
    high = known + (1 - covered)
    assert high == Decimal('.32') and known / covered == Decimal('.15')
    print('Unconditional bounds', known, high, 'Conditional on the shortlist', known / covered)


if __name__ == '__main__':
    verify_lesson()
    verify_supply()
    verify_probabilities()
