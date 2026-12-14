"""Verify the released 72 recapture exercises from their local setup positions.
The earlier game history and source rows are deliberately unavailable.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
import chess

SOURCES = {
    "mitchell2017": {
        "title": "Chess Game Dataset (Lichess), version 1",
        "credit": "Mitchell J, Lichess contributors",
        "url": "https://www.kaggle.com/datasets/datasnaek/chess",
        "license": "CC0-1.0",
        "file": "games.csv",
        "sha256": "e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129"
    },
    "lichess201301": {
        "title": "Lichess standard rated games, January 2013",
        "credit": "Lichess contributors",
        "url": "https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst",
        "license": "CC0-1.0",
        "file": "lichess_db_standard_rated_2013-01.pgn.zst",
        "sha256": "aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635"
    }
}


def identifier(setup, history):
    return hashlib.sha256((setup + ' ' + history[0]).encode('ascii')).hexdigest()[:16]


def require(test, msg):
    if not test:
        raise ValueError(msg)


def move(b, uci):
    m = chess.Move.from_uci(uci)
    require(m.uci() == uci and m in b.legal_moves, f'illegal move {uci} in {b.fen()}')
    return m


def mates(b):
    """All mating moves, including any alternative the exercise did not propose."""
    wins = []
    for reply in b.legal_moves:
        b.push(reply)
        if b.is_checkmate():
            wins.append(reply)
        b.pop()
    return wins


def classify(b, m, other, threat):
    """Return an exact proof of mate, an occupied square, or a unique legal reply."""
    z = b.copy(stack=False)
    z.push(m)
    require(not z.is_check() and (not z.is_game_over()), 'recapture checks or ends game')
    winners = mates(z)
    out = {'move': m.uci()}
    if winners:
        require(winners == [threat], 'mate must be unique and match the common threat')
        out['result'] = 'mate'
    elif threat not in z.legal_moves:
        block = chess.between(threat.from_square, threat.to_square) & z.occupied
        require(
            block == chess.BB_SQUARES[other.from_square] and z.color_at(other.from_square) == b.turn,
            'no single friendly obstruction left by other recapture',
        )
        # Remove the obstruction only on this temporary copy. The move must then
        # be legal and give check. We make no claim it would still be mate.
        z.remove_piece_at(other.from_square)
        require(z.is_valid() and z.is_legal(threat), 'obstruction fails to explain legality')
        out.update(result='blocked', blocker=chess.square_name(other.from_square))
    else:
        out['result'] = 'defended'
    z.push(threat)
    require(z.checkers() == chess.SquareSet([threat.to_square]), 'threat is not a direct, single check')
    if out['result'] == 'defended':
        replies = list(z.legal_moves)
        require(len(replies) == 1, 'defense must be unique')
        out['defense'] = replies[0].uci()
    return out


def derive_root(source, setup, history, threat, rescue=None):
    """Replay the final opposing capture from the supplied setup FEN."""
    require(source in SOURCES and isinstance(history, list) and len(history)==1, 'missing capture')
    b = chess.Board(setup)
    require(b.is_valid() and b.fen() == setup, 'invalid setup')
    for uci in history:
        require(not b.is_game_over(), 'play after game over')
        m = move(b, uci)
        capture = b.is_capture(m) and (not b.is_en_passant(m)) and (not m.promotion)
        b.push(m)
    require(capture and (not b.is_check()) and (not b.is_game_over()), 'last move must be a nonchecking ordinary capture')
    captures = sorted(b.generate_legal_moves(to_mask=chess.BB_SQUARES[m.to_square]), key=lambda x: x.uci())
    require(len(captures) == 2 and not any(c.promotion for c in captures), 'need two recaptures')
    t = chess.Move.from_uci(threat)
    sliders = (chess.ROOK, chess.BISHOP, chess.QUEEN)
    require(
        b.color_at(t.from_square) != b.turn and b.piece_type_at(t.from_square) in sliders,
        'bad attacking piece',
    )
    branches = [classify(b, c, captures[1 - i], t) for i, c in enumerate(captures)]
    require(any((r['result'] != 'blocked' for r in branches)), 'at least one branch must allow this check')
    root = {'id': identifier(setup,history), 'setupFen': setup, 'source': source, 'history': history, 'threat': t.uci(), 'recaptures': branches}
    if rescue:
        r = move(b, rescue)
        require(r not in captures, 'rescue cannot be a failed recapture')
        z = b.copy(stack=False)
        z.push(r)
        require(not mates(z), 'alternative allows immediate mate')
        root['rescue'] = rescue
    require(bool(rescue) == all((x['result'] == 'mate' for x in branches)), 'rescue required exactly when both recaptures lose')
    return root, (b.board_fen(), b.turn)


def manifest(roots):
    return {
        'version': 2,
        'sources': {k: SOURCES[k] for k in sorted({r['source'] for r in roots})},
        'roots': roots,
    }


def verify(data):
    roots = data['roots']
    require(roots and data == manifest(roots), 'manifest metadata or ordering differs')
    require(hashlib.sha256(' '.join(r['id'] for r in roots).encode()).hexdigest() ==
            '515ad3a56127c2f17953b98fc4bd6fcf1551f996a956e0695d3afdd07e998566', 'exercise sequence differs')
    ids = set()
    seen = set()
    stats = Counter()
    for r in roots:
        expected, position = derive_root(r['source'], r['setupFen'], r['history'], r['threat'], r.get('rescue'))
        require(expected == r, f"wrong label, witness or ID on {r.get('id')}")
        require(r['id'] not in ids and position not in seen, 'duplicate or transposed root')
        ids.add(r['id'])
        seen.add(position)
        stats['/'.join(sorted((x['result'] for x in r['recaptures'])))] += 1
    return stats


def mate_within_two(b):
    """Find an attacking move that wins now or forces mate on the following turn."""
    for attack in b.legal_moves:
        b.push(attack)
        if b.is_checkmate():
            b.pop()
            return attack.uci()
        if b.is_game_over():
            b.pop()
            continue
        for defense in b.legal_moves:
            b.push(defense)
            survives = not mates(b)
            b.pop()
            if survives:
                break
        else:
            b.pop()
            return attack.uci()
        b.pop()
    return None


def check_horizon(root):
    b = chess.Board(root['setupFen'])
    for m in root['history']:
        b.push_uci(m)
    moves = [r['move'] for r in root['recaptures'] if r['result'] != 'mate']
    if root.get('rescue'):
        moves.append(root['rescue'])
    for m in moves:
        b.push_uci(m)
        win = mate_within_two(b)
        b.pop()
        if win:
            raise ValueError(f"{root['id']}: {m} permits a forced mate via {win}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path, help='release bank to check')
    parser.add_argument('--horizon', action='store_true', help='also exclude a forced opponent mate in two')
    args = parser.parse_args()
    data = json.loads(args.path.read_text())
    stats = verify(data)
    if args.horizon:
        for root in data['roots']:
            check_horizon(root)
        print('All designated non-mates and alternatives survive a forced-mate-in-two search.')
    print(f'Verified {sum(stats.values())} unique positions, {dict(stats)}')


if __name__ == '__main__':
    main()
