"""Safe output omits positions, history, moves, ratings, players, dates and order."""
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import sys
from time import monotonic

import chess
import chess.engine

BUDGETS = (2048, 16384, 65536)
VALUE = {chess.PAWN:1, chess.KNIGHT:3, chess.BISHOP:3, chess.ROOK:5, chess.QUEEN:9}


def position(row):
    b = chess.Board()
    for uci in row['moves']:
        b.push_uci(uci)
    assert b.is_check() and not b.is_game_over()
    legal = list(b.legal_moves)
    assert sorted(row['allowed']) == sorted(m.uci() for m in legal)
    witness = [b.parse_uci(u) for u in row['witness']]
    king = b.king(b.turn)
    assert sorted(witness, key=str) == sorted([m for m in legal if m.from_square != king], key=str)
    rest = [m for m in legal if m.from_square == king]
    ordered = witness + sorted(rest, key=str)
    assert len(ordered) == len(set(ordered)) == len(legal)
    assert row['actual'] is None or row['actual'] in row['allowed']
    return b, ordered


def one(sf, b, move, nodes):
    # UCI ucinewgame clears Stockfish's state at each search. Keep the game history.
    info = sf.analyse(b, chess.engine.Limit(nodes=nodes), game=object(), root_moves=[move])
    assert info['pv'][0] == move
    score = info['score'].pov(b.turn)
    assert score.mate() != 0
    return ('M' + str(score.mate()) if score.is_mate() else score.score(), info['nodes'])


def score_row(sf, row, consumed):
    b, moves = position(row)
    nw = len(row['witness'])
    def cheapest(i):
        move = moves[i]
        return (not b.is_capture(move), VALUE[b.piece_type_at(move.from_square)])
    cheap = min(range(nw), key=cheapest)
    maia = row['witness'].index(row['preferred'])
    actual = row['actual']
    played = (row['witness'].index(actual) if actual in row['witness']
              else -1 if actual else -2)
    via_capture = [int(b.is_capture(m)) for m in moves[:nw]]
    mate = []
    for i, m in enumerate(moves):
        b.push(m)
        if b.is_checkmate():
            mate.append(i)
        b.pop()
    scores = []
    for nodes in BUDGETS:
        values = []
        for i, m in enumerate(moves):
            value, visited = one(sf, b, m, nodes)
            consumed['all', nodes] += visited
            if i < nw and nw >= 2:
                consumed['selector', nodes] += visited
            values.append(value)
            assert (value == 'M1') == (i in mate)
        scores.append(values)
    return [row['block'], via_capture, played, cheap, maia, mate, *scores]


def main():
    binary, histories = sys.argv[1:]
    data = json.loads(Path(histories).read_text())
    assert chess.__version__ == '1.11.2'
    digest = sha256(Path(binary).read_bytes()).hexdigest()
    records = data.pop('output')
    for r in records:
        position(r)
    sys.stderr.write('Cross-checked all legal replies with python-chess.\n')
    times = monotonic()
    consumed = Counter()
    rows = []
    batch = -1
    with chess.engine.SimpleEngine.popen_uci(binary) as sf:
        assert sf.id['name'] == 'Stockfish 17.1'
        sf.configure({'Threads':1, 'Hash':16})
        data.update(stockfish=digest, chess=chess.__version__, budgets=list(BUDGETS))
        for i, r in enumerate(records):
            if r['block'] != batch:
                batch = r['block']
                consumed = Counter()
            result = score_row(sf, r, consumed)
            rows.append(result)
            if (i+1) % 50 == 0 or i+1 == len(records):
                print('Searched', i+1, 'of', len(records), 'in', round(monotonic()-times), 's',
                      file=sys.stderr, flush=True)
            block = data['blocks'][batch]
            block['nodes'] = {key: [consumed[key,k] for k in BUDGETS] for key in ('all','selector')}
    # Sorting by the serialized scores discards hash order.
    data['rows'] = sorted(rows, key=json.dumps)
    assert len(rows) == sum(b['positive'] for b in data['blocks'])
    print(json.dumps(data, separators=(',',':'), sort_keys=True))


if __name__ == '__main__':
    main()
