"""Link a replay to the sanitized score arrays. Never write source data into the release."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import sys

import chess
import chess.engine
from search import position, VALUE, one, score_row


def match(row, sf, index, rows):
    # The inexpensive budget plus the selector indices is normally sufficient.
    # A tie with different higher scores requires replaying those searches too.
    b, moves = position(row)
    n = len(row['witness'])
    def cheapest(i):
        m = moves[i]
        return (not b.is_capture(m), VALUE[b.piece_type_at(m.from_square)])
    choice = min(range(n), key=cheapest)
    preferred = row['witness'].index(row['preferred'])
    actual = row['actual']
    game = row['witness'].index(actual) if actual in row['witness'] else (-1 if actual else -2)
    captures = [int(b.is_capture(m)) for m in moves[:n]]
    low = [one(sf,b,m,2048)[0] for m in moves]
    mates = [i for i,v in enumerate(low) if v == 'M1']
    signature = [row['block'],captures,game,choice,preferred,mates,low]
    ids = index[json.dumps(signature)]
    assert ids
    if len(ids)>1 and any(rows[i] != rows[ids[0]] for i in ids):
        full = score_row(sf,row,Counter())
        selected = next(i for i in ids if rows[i] == full)
        ids.remove(selected)
        return selected
    return ids.pop()


if __name__ == '__main__':
    engine, histories, scores, destination = sys.argv[1:]
    data = json.loads(Path(histories).read_text())
    source = json.loads(Path(scores).read_text())
    assert data['audit'] == source['audit']
    assert all({k:v for k,v in baseline.items() if k!='nodes'} == original
               for baseline,original in zip(source['blocks'],data['blocks'],strict=True))
    assert source['stockfish'] == sha256(Path(engine).read_bytes()).hexdigest()
    rows = source['rows']
    index = defaultdict(list)
    for i, r in enumerate(rows):
        if len(r[1])>1:
            index[json.dumps(r[:7])].append(i)
    linked = []
    with chess.engine.SimpleEngine.popen_uci(engine) as sf:
        sf.configure({'Threads':1,'Hash':16})
        for r in data['output']:
            if len(r['witness']) > 1:
                i = match(r,sf,index,rows)
                linked.append([i,r])
    assert not any(index.values())
    assert len(linked)==sum(b['choice'] for b in data['blocks'])
    Path(destination).write_text(json.dumps(sorted(linked)))
    print('Score rows linked',len(linked),file=sys.stderr)
