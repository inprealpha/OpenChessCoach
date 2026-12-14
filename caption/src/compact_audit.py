"""Cross-check displayed predicates in the compact candidate with python-chess."""
from collections import Counter
import json, chess
from audit import step, recaps, wrapped

def live(m):
    assert m and not m.m.promotion and not m.pre.is_castling(m.m) and not m.pre.is_en_passant(m.m)
    assert m.post.outcome() is None and not m.post.is_fifty_moves() and not m.post.has_legal_en_passant()
    return m

def check_one(row):
    kind=row['kind']
    message=row['note']
    root=chess.Board(row['fen'])
    a=live(step(root,row['played'][0]))
    r=live(step(a.post,row['played'][1]))
    b=live(step(root,row['better'][0]))
    if kind in ('recover','cover','check'):
        same=live(step(b.post,row['played'][1]))
        assert r.taken==same.taken and r.b not in [a.b,b.b]
        if kind=='recover':
            assert r.taken and not recaps(r) and any(not m.promotion for m in recaps(same))
            if 'your ' in message['better']:
                assert any(m.from_square==b.b for m in recaps(same))
            text=f'{b.san} lets you take back if the {r.A} {r.who} takes on {r.B}.'
        elif kind=='cover':
            assert not r.taken and not recaps(r)
            assert any(m.from_square==b.b and not m.promotion for m in recaps(same))
            text=f'{b.san} covers {r.B} if their {r.who} moves there from {r.A}.'
        else:
            assert r.check and not same.check
            text=f'After {a.san}, {r.san} gives check. {b.san} avoids that check.'
    elif kind in ('dodge','block'):
        orig=a.a if r.b==a.b else r.b
        end=b.b if b.a==orig else orig
        assert root.piece_at(orig)==a.post.piece_at(r.b)==b.post.piece_at(end)
        assert r.taken and not a.taken and not recaps(r) and not recaps(b,end)
        if kind=='block':
            assert end==orig==r.b and chess.between(r.a,r.b)&chess.BB_SQUARES[b.b]
            text=f'{b.san} blocks their {r.who}’s path to your {r.taken} on {r.B}.'
        else:
            text=f'After {a.san}, they can take your {r.taken} on {r.B}. {b.san} avoids that.'
    elif kind=='clear':
        t=live(step(b.post,row['better'][1]))
        w=live(step(t.post,row['better'][2]))
        assert w.b==b.a or chess.between(w.a,w.b)&chess.BB_SQUARES[b.a]
        assert root.piece_at(w.a)==w.pre.piece_at(w.a)
        assert a.post.piece_at(b.a)==root.piece_at(b.a) and b.post.piece_at(b.a) is None
        text=f'{b.san} clears {b.A} for your {w.who} on {w.A}.'
    else:
        raise ValueError(kind)
    assert text==message['short']
    assert wrapped(text,260)<=2

for split in ['development','test']:
    rows=[json.loads(x) for x in open(split+'.compact.jsonl')]
    counts=Counter()
    for row in rows:
        if row['kind']=='skip': continue
        check_one(row)
        counts[row['kind']]+=1
    print(split,'verified',sum(counts.values()),'of',len(rows),dict(counts))
    print('Two existing handlers',sum(r['baseline'] for r in rows),'union',sum(bool(r['baseline'] or r.get('note')) for r in rows))
