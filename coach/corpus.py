"""Audit the saved app outputs independently, using chess==1.11.2."""
import gzip
import json
from collections import Counter, defaultdict
import chess
from scores import DATA, rows

VALUES = [0, 1, 3, 3, 5, 9, 0]
counts = Counter()
distinct = defaultdict(set)


def position(board, side, by_origin=False):
    """Material balance by piece type. Optionally trace new pieces back to pawns."""
    signed = Counter()
    for sq, piece in board.piece_map().items():
        role = piece.piece_type
        if by_origin and board.promoted & chess.BB_SQUARES[sq]:
            role = chess.PAWN
        signed[role] += 1 if piece.color == side else -1
    return signed


def exchange(delta):
    """Cancel identical types, then pairs of remaining opposite-color minor pieces."""
    a, b = delta[chess.KNIGHT], delta[chess.BISHOP]
    if a*b < 0:
        offset = min(abs(a),abs(b)) * (1 if a>0 else -1)
        delta[chess.KNIGHT] -= offset
        delta[chess.BISHOP] += offset
    balance = Counter({chess.piece_name(k):v for k,v in delta.items()})
    return [+balance, -balance]


def piece(board, entry):
    sq = chess.parse_square(entry['square'])
    assert entry['role'] == chess.piece_name(board.piece_type_at(sq))
    assert entry['side'] == ('white' if board.color_at(sq) else 'black')
    return sq


def threats(board, records):
    for t in records:
        counts['threats'] += 1
        origin = piece(board, t['attacker'])
        target = piece(board, t['piece'])
        side = board.color_at(target)
        assert board.color_at(origin) != side
        covered = board.attackers(side, target)
        if 'guard' in t:
            assert piece(board,t['guard']) in covered and not t['defended']
            counts['geometric guard'] += 1
            distinct['guard boards'].add(board.fen())
        elif not t['defended']:
            assert not covered
            counts['no guard'] += 1
        sample = board.copy(stack=False)
        if sample.turn == side:
            if sample.is_check():
                # There is no lawful pass when checked. Only verify geometry.
                assert 'guard' not in t
                counts['geometry only'] += 1
                continue
            sample.push(chess.Move.null())
            counts['hypothetical turn'] += 1
        candidates = [m for m in sample.generate_legal_captures()
                      if m.from_square == origin and m.to_square == target
                      and m.promotion in (None,chess.QUEEN)]
        assert len(candidates) == 1
        sample.push(candidates[0])
        assert any(m.to_square == target for m in sample.generate_legal_captures()) == t['defended']
        counts['recapture tested'] += 1


def check(record):
    b = chess.Board(record['fen'])
    assert b.is_valid()
    pv = record['pv'].split()
    side, n = b.turn, record['n']
    assert 0 < n <= len(pv)
    counts['raw'] += record.get('copies',1)
    counts['unique'] += 1
    counts[record['status']] += 1
    root = position(b,side)
    for i, u in enumerate(pv,1):
        b.push_uci(u)
        if i == 1 and record.get('threats'):
            counts['with threats'] += 1
            threats(b,record['threats'])
        if i == n:
            end = b.copy(stack=False)
    if record['status'] == 'mate':
        return
    counts['tested material'] += 1
    # Compare the final board with the original board, independently of the
    # app's capture ordering. A promotion changes value even without a capture.
    delta = position(end,side)
    delta.subtract(root)
    assert sum(VALUES[k]*v for k,v in delta.items()) == record['net']
    final = list(map(Counter,record['roles']))
    interim = list(map(Counter,record.get('interim',final)))
    early = list(map(Counter,record.get('early',interim)))
    assert exchange(delta) == interim
    origins = position(end,side,by_origin=True)
    origins.subtract(root)
    assert exchange(origins) == final
    squares = {piece(end,p) for p in record.get('promoted',[])}
    assert squares == set(chess.SquareSet(end.promoted))
    assert len(squares) == len(record.get('promoted',[]))
    ident = (record['fen'],tuple(pv[:n]))
    categories = {'old role mismatch':early != interim,
                  'promotion':any(len(u)>4 for u in pv[:n]),
                  'surviving promotion':bool(squares)}
    for key,active in categories.items():
        if active:
            counts[key] += 1
            if record['status']=='eligible':
                counts['eligible '+key] += 1
                distinct['eligible '+key].add(ident)


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run without -O to keep the checks enabled.')
    seen = set()
    with gzip.open(DATA/'depth14.jsonl.gz','rt',encoding='utf-8') as f:
        for record in map(json.loads,f):
            check(record)
            seen.add((record['fen'],record['pv'],tuple(record['score'].items())))
    assert counts['unique']==len(seen)
    edits = [r for r in rows('material') if 'finalText' in r]
    assert len(edits)==counts['eligible surviving promotion']
    assert {(e['fen'],tuple(e['prefix'].split())) for e in edits}==distinct['eligible surviving promotion']
    print('Per candidate',dict(counts))
    print('Distinct examples', {k:len(v) for k,v in distinct.items()})
