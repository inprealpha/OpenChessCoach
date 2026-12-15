"""An independent legal replay. No player identifiers or persistent per-game records."""
from collections import Counter
import json
import sys
import chess

if not __debug__ or chess.__version__ != '1.11.2':
    raise SystemExit('Use chess 1.11.2 with Python assertions enabled')

def key(board):
    return (board.pawns, board.knights, board.bishops, board.rooks, board.queens, board.kings,
            board.occupied_co[chess.WHITE], board.turn, board.castling_rights,
            board.ep_square if board.has_legal_en_passant() else None)

def verify(item):
    words, moves, player, anchor, expected = item
    assert len(words) == len(moves)
    board = chess.Board()
    seen = Counter([key(board)])
    after_claim = ended = False
    found = []
    for ply, (word, uci) in enumerate(zip(words, moves), start=1):
        own = board.turn == (player == 'white')
        assert board.push_san(word).uci() == uci
        if ended:
            continue
        position = key(board)
        seen[position] += 1
        checked = board.is_check()
        ended = (seen[position] >= 5 or board.halfmove_clock >= 150 or
                 board.is_insufficient_material() or not any(board.legal_moves))
        if ended:
            continue
        if seen[position] >= 3 or board.halfmove_clock >= 100:
            after_claim = True
            continue
        if not own or not checked or (anchor and found):
            continue
        king = board.king(board.turn)
        legal = sorted(m.uci() for m in board.legal_moves)
        other = sorted(m.uci() for m in board.legal_moves if m.from_square != king)
        reply = moves[ply] if ply < len(moves) else None
        if reply:
            assert reply in legal
        status = ('missing' if not reply else 'nonKing' if reply in other else
                  'kingYes' if other else 'kingNo')
        found.append([ply, after_claim, 'white' if board.turn else 'black', legal, other, status])
    assert found == expected
    return len(found)

games = offers = 0
for row in sys.stdin:
    try:
        offers += verify(json.loads(row))
    except Exception:
        raise SystemExit(f'Independent replay disagreed on account-game {games + 1}') from None
    games += 1
print(json.dumps([games, offers]))
