"""Make a short blind comparison or regenerate its separate answer key."""
import json
from pathlib import Path
from hashlib import sha256
import sys
from collections import Counter
import chess
import chess.engine
from search import position, VALUE, score_row

def cards(rows):
    counts = [0, 0]
    for row in rows:
        g = row['block']
        if counts[g] == 12 or len(row['witness']) < 2:
            continue
        b, ordered = position(row)
        first = ordered[0]
        cheap = min(ordered[:len(row['witness'])],
                    key=lambda m: (not b.is_capture(m), VALUE[b.piece_type_at(m.from_square)]))
        if first == cheap:
            continue
        counts[g] += 1
        i = sum(counts)
        swapped = sha256(f'proof-display-{i}'.encode()).digest()[0] % 2
        a, z = (cheap, first) if swapped else (first, cheap)
        yield i, b, a, z, row
    assert counts == [12, 12]

def show(items):
    print('# Two ways to answer check\n')
    print('The side to play is in check. A and B both legally answer it without moving the king. '
          'Diagrams have White at the bottom. Capitals are White pieces.')
    for i, b, a, z, _ in items:
        prev = b.copy()
        last = prev.pop()
        print(f'\n## {i:02d} · {("Black" if prev.turn == chess.BLACK else "White")} played {prev.san(last)}\n')
        print(f'**{"White" if b.turn else "Black"} to play**　 A {b.san(a)}　 B {b.san(z)}\n')
        print('~~~')
        for r, line in enumerate(str(b).splitlines()):
            print(8-r, line)
        print('  a b c d e f g h')
        print('~~~\n')
        print('`' + b.fen() + '`')

def key(items, binary):
    output = []
    with chess.engine.SimpleEngine.popen_uci(binary) as engine:
        engine.configure({'Threads': 1, 'Hash':16})
        for i, b, a, z, row in items:
            scores = score_row(engine, row, Counter())
            output.append([i, 'A' if a.uci() == row['witness'][0] else 'B', scores])
    print(json.dumps(output,separators=(',',':')))

if __name__ == '__main__':
    batch = cards(json.loads(Path(sys.argv[1]).read_text())['output'])
    if len(sys.argv) == 2:
        show(batch)
    else:
        key(batch, sys.argv[2])
