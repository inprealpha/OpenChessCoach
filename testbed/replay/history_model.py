# SPDX-License-Identifier: AGPL-3.0-or-later
"""Hold a final position and both reference ratings fixed. Vary the six-move history only."""
from history import ORDERS, CANDIDATE, position
from events import chess
from model import Model, engine
from deep import pv
import json


def run():
    model = Model()
    paths = [position(p.split()) for p in ORDERS]
    assert len({b.fen() for b in paths}) == 1
    bare = chess.Board(paths[0].fen())
    p = [model(b)[CANDIDATE] for b in paths]
    with engine() as sf:
        lines = pv(sf, bare, 500000, 5)
        focused = pv(sf, bare, 250000, 4, ['f3e5', 'd2d3', 'b1c3', 'e1g1'])
    return dict(fen=bare.fen(), move=CANDIDATE, maia_by_route=p,
                maia_without_history=model(bare)[CANDIDATE], engine=lines, focused=focused)


if __name__ == '__main__':
    data = run()
    print(data)
    with open('history_model.json', 'w') as f:
        json.dump(data, f, indent=2)
