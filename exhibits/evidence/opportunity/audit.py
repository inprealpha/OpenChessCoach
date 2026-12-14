"""Verify the four recorded exercises. Requires the chess 1.11.2 Python package."""
import json
from pathlib import Path
import chess

def mate_moves(board):
    found = []
    for move in board.legal_moves:
        board.push(move)
        if board.is_checkmate():
            found.append(move.uci())
        board.pop()
    return sorted(found)

def forced_in_two(board):
    # For each possible attack, find at least one legal answer without an immediate mate.
    for attack in board.legal_moves:
        board.push(attack)
        forced = not board.is_game_over()
        for reply in board.legal_moves:
            board.push(reply)
            has_mate = bool(mate_moves(board))
            board.pop()
            if not has_mate:
                forced = False
                break
        board.pop()
        if forced:
            return True
    return False

def verify(samples):
    replies = 0
    credit = 0
    assert len(samples) == 4
    for sample in samples:
        b = chess.Board(sample['fen'])
        assert b.is_valid()
        total = 0
        for row in sample['rows']:
            u = row['setup']['uci']
            assert b.san(b.parse_uci(u)) == row['setup']['san']
            b.push_uci(u)
            assert b.fen() == row['setup']['fenAfter']
            total += b.legal_moves.count()
            assert mate_moves(b) == ([row['mate']] if row['mate'] else [])
            for check in row['checks']:
                r = b.parse_uci(check['uci'])
                assert b.san(r) == check['san']
                b.push(r)
                assert b.is_check()
                assert sorted((m.uci(), b.san(m)) for m in b.legal_moves) == sorted((e['uci'], e['san']) for e in check['escapes'])
                b.pop()
            if row['mate'] is None:
                assert not forced_in_two(b)
            b.pop()
        print(sample['fen'], total, 'legal replies verified')
        replies += total
        guesses = 0
        for row in sample['rows']:
            direct = [c for c in row['checks'] if not any(e['uci'][2:4] == c['uci'][2:4] for e in c['escapes'])]
            chosen = direct[0]['uci'] if len(direct) == 1 else None
            guesses += int(chosen == row['mate'])
        assert guesses == sample['shortcut']
        credit += guesses
    assert replies == 459 and credit == 10
    print(replies, 'total replies, shortcut score', credit, 'of 12')


if __name__ == '__main__':
    verify(json.loads(Path(__file__).with_name("trios.json").read_text()))
