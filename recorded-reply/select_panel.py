"""Pick once, from legal moves and archive order only. No app or engine inputs."""
from hashlib import sha256
import json
import sys
import chess
import chess.pgn

assert chess.__version__ == "1.11.2"
COUNT = 400


def captures(board, details=False):
    """Non-king captures leaving a live board. A recapture must remove the taker."""
    choices = {}
    for take in board.generate_legal_captures():
        if board.piece_type_at(take.from_square) == chess.KING:
            continue
        board.push(take)
        if not board.is_insufficient_material() and any(board.generate_legal_moves()):
            # A capture resets the move clock and cannot repeat any prior board.
            # Its destination is occupied even when the capture itself was en passant.
            target = chess.BB_SQUARES[take.to_square]
            answers = sorted(m.uci() for m in board.generate_legal_captures(to_mask=target))
            choices[take.uci()] = dict(answers=answers)
            if details:
                choices[take.uci()].update(fen=board.fen(),
                                           legal=sorted(m.uci() for m in board.legal_moves))
        board.pop()
    return choices


def select(game, ordinal):
    board = game.board()
    line = list(game.mainline_moves())
    chosen = None
    for ply, move in enumerate(line[:-1], 1):
        assert board.is_legal(move)
        board.push(move)
        # Match Review at this ply. A claimed draw or terminal board may not prompt.
        if board.is_game_over() or board.halfmove_clock >= 100 or board.is_repetition(3):
            continue
        options = captures(board)
        if not options:
            continue
        both = len({bool(v["answers"]) for v in options.values()}) == 2
        # Lexicographic minimum of (fallback flag, SHA-256, one-based ply).
        # No use of the observed continuation or engine ranking in this priority.
        priority = (not both, sha256(f"reply-scope-v1/{ordinal}/{ply}".encode()).digest(), ply)
        if chosen is None or priority < chosen[0]:
            chosen = priority, board.copy(stack=False)
    if chosen is None:
        return
    (fallback, _, ply), board = chosen
    reply = line[ply]
    assert board.is_legal(reply)
    return dict(group="fallback" if fallback else "bothAvailable",
                ply=ply, moves=[m.uci() for m in line[:ply+3]],
                fen=board.fen(), allowed=sorted(m.uci() for m in board.legal_moves),
                options=captures(board, details=True))


def main():
    included = skipped = 0
    rows = []
    while included < COUNT:
        game = chess.pgn.read_game(sys.stdin)
        assert game is not None and not game.errors
        if (game.headers.get("Variant", "Standard") != "Standard"
                or game.board().fen() != chess.STARTING_FEN):
            skipped += 1
            continue
        included += 1
        row = select(game, included)
        if row:
            rows.append(row)
    for _ in iter(lambda: sys.stdin.read(1024 * 1024), ""):
        pass  # let zstd finish and check the entire input
    json.dump(dict(games=included, skippedNonstandard=skipped, rows=rows),
              sys.stdout, separators=(",", ":"), sort_keys=True)


if __name__ == "__main__":
    main()
