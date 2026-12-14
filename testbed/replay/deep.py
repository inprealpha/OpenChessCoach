# SPDX-License-Identifier: AGPL-3.0-or-later
"""More expensive independent screen of candidate illustrations. Offline only."""
from bank import pull, save
from model import engine
from events import chess
from replication import adjust
from policy import Root
from prospective import options
import time
EXAMPLES = [
    ('d4 d5 c4', 'dxc4', 'e2e3', 'e6', 'e2e3', 'c6', 'b1c3', 'e2e3'),
    ('e4 c5 c3', 'd6', 'd2d4', 'Nc6', 'd2d4', 'Nf6', 'e4e5', 'd2d4'),
    ('d4 Nf6 Nf3', 'g6', 'c1f4', 'e6', 'e2e3', 'd5', 'c1f4', 'e2e3'),
    ('d4 d5 e3 e6', 'Bd3', 'c7c5', 'Nf3', 'g8f6', 'c4', 'c7c5', 'g8f6'),
    ('e4 d5 e5', 'd4', 'g1f3', 'c5', 'g1f3', 'Bf5', 'd2d4', 'g1f3'),
    ('e4 e5 Nf3 Nc6', 'Bc4', 'f8c5', 'Bb5', 'f8c5', 'c3', 'g8f6', 'f8c5'),
]


def pv(sf, b, n, k, moves=None):
    rows = sf.analyse(b, chess.engine.Limit(nodes=n), multipv=k, game=object(),
                      root_moves=([b.parse_uci(m) for m in moves] if moves else None))
    out = {}
    for r in rows:
        u = r['pv'][0].uci()
        out[u] = {'cp': r['score'].pov(b.turn).score(mate_score=10000),
                  'depth': r['depth'], 'line': b.variation_san(r['pv'][:7])}
    return out


def audit(sf, ctx, mov):
    wide = pv(sf, ctx.board, 350000, 6)
    high = next(iter(wide))
    options = list(dict.fromkeys([high, *mov]))
    focused = pv(sf, ctx.board, 160000, len(options), options)
    return {'r': ctx.r, 'moves': mov, 'opponent_p': ctx.prob, 'wide': wide, 'focused': focused}


def main():
    db = pull('priors.jsonl')
    known = pull('deep.jsonl')
    t = time.time()
    with engine() as sf, open('deep.jsonl', 'a') as f:
        for parent, ar, u, qr, v, yr, s, tgt in EXAMPLES:
            p = tuple(parent.split())
            root = Root(p, db)
            a = root.get(ar)
            q = root.get(qr)
            y = root.get(yr)
            if qr != options(root, a)[0].r:
                print('warning, q not ordinary', parent)
            known_before = adjust(y, u)
            known_after = adjust(y, u, v)
            top = [(m, round(float(adjust(q, u)[q.index[m]]), 4))
                   for m in sorted(q.uci, key=lambda x: -adjust(q, u)[q.index[x]])[:4]]
            print('example', parent, 'question', top, 'before', [round(float(known_before[y.index[m]]), 4) for m in (
                s, tgt)], 'after', [round(float(known_after[y.index[m]]), 4) for m in (s, tgt)], flush=True)
            for ctx, moves in ((a, [u]), (q, list(dict.fromkeys([v, top[0][0]]))), (y, [s, tgt])):
                if ctx.prefix not in known:
                    known[ctx.prefix] = audit(sf, ctx, moves)
                    save(f, ctx.prefix, known[ctx.prefix])
                result = known[ctx.prefix]
                print(ctx.r, round(ctx.prob, 3), [(m, x['cp']) for m, x in result['wide'].items()], [
                      (m, x['cp']) for m, x in result['focused'].items()], round(time.time()-t, 2), flush=True)


if __name__ == '__main__':
    main()
