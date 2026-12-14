"""Prove that one repeated reply allows mate in at most five White moves.

Every Black move is enumerated. Only one White policy is tested. This gives
an upper bound. It does not rule out a quicker mate or evaluate other moves.
Requires the chess 1.11.2 package.
"""
from collections import Counter
import chess

START = "6k1/1pp3pp/p3R3/8/r1PP4/8/7P/5R1K b - - 0 26"


def play(board, token):
    move = board.parse_san(token)
    assert board.san(move) == token, (board.fen(), token, board.san(move))
    next_board = board.copy(stack=False)
    next_board.push(move)
    return next_board


def defenses(board):
    assert board.turn == chess.BLACK and not board.is_game_over()
    for move in board.legal_moves:
        token = board.san(move)
        yield token, play(board, token)


def endings():
    root = play(chess.Board(START), "g5")
    checked = play(root, "Re8+")
    assert [san for san, _ in defenses(checked)] == ["Kg7"]
    quiet = play(root, "Re5")
    attempt = play(quiet, "Kg7")
    check = play(attempt, "Rxg5+")
    for first, board in defenses(check):
        if first == "Kh8":
            yield ["Rxg5+", first, "Rf8#"], play(board, "Rf8#")
            continue
        assert first == "Kh6"
        trap = play(board, "h4")
        for second, position in defenses(trap):
            line = ["Rxg5+", first, "h4", second]
            if second != "Ra1":
                yield line + ["Rf6#"], play(position, "Rf6#")
                continue
            captured = play(position, "Rxa1")
            for third, played in defenses(captured):
                back = play(played, "Rf1")
                for fourth, final in defenses(back):
                    yield line + ["Rxa1", third, "Rf1", fourth, "Rf6#"], play(final, "Rf6#")


if __name__ == "__main__":
    counts = Counter()
    for line, final in endings():
        assert final.is_checkmate() and final.turn == chess.BLACK
        counts[(len(line) + 1) // 2] += 1
    assert counts == Counter({2: 1, 3: 10, 5: 22})
    print("All legal defenses covered. Terminal lines by White moves used", dict(sorted(counts.items())))
