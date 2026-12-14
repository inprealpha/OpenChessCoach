# SPDX-License-Identifier: AGPL-3.0-or-later
"""Export six ordinary legal opening positions and their measurements, with no game identities."""
from pathlib import Path
import json
from events import chess
from bank import pull
from model import board
from deep import EXAMPLES


def illustrations():
    db = pull('priors.jsonl')
    small = pull('sf-24000-6.jsonl')
    large = pull('legal-90000.jsonl')
    deep = pull('deep.jsonl')
    out = []
    for parent, a, u, q, v, y, x, z in EXAMPLES[:2]:
        p = tuple(parent.split())
        root = board(p)
        source = dict(parent=parent, observed=u, additional=v, compare=[x, z], branches=[])
        for role, reply in zip(('game', 'question', 'future'), (a, q, y)):
            key = p + (reply,)
            b = board(key)
            legal = {m.uci(): b.san(m) for m in b.legal_moves}
            assert set(db[key]) == set(legal)
            source['branches'].append(dict(
                role=role,
                reply=reply,
                opponent_probability=db[p][root.parse_san(reply).uci()],
                fen=b.fen(),
                legal=legal,
                maia=db[key],
                brief=small[key],
                all_moves=large[key],
                deep=deep[key]['wide'],
                focused=deep[key]['focused'],
            ))
        out.append(source)
    return out


if __name__ == '__main__':
    Path('examples.json').write_text(json.dumps(illustrations(), indent=2) + '\n')
