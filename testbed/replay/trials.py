# SPDX-License-Identifier: AGPL-3.0-or-later
"""Chronological opportunities to replay at legal sibling branches of the same opening."""
from collections import Counter
from events import stream
from typing import NamedTuple
import time


class Answer(NamedTuple):
    reply: str
    move: str
    outcome: int
    elo: int
    rival: int
    opp: int
    speed: str
    follow: tuple
    event: int


class Trial(NamedTuple):
    player: int
    prefix: tuple
    answers: tuple


def grow(depths=range(4, 11), speeds=('Blitz', 'Classical'), minimum=4, summary=False, source=None, group=None):
    # Avoid counting repeated games at the same branch as new tests.
    start = time.time()
    data = sorted((e for e in stream(max(depths)+5, source=source, group=group)
                  if e.speed in speeds), key=lambda e: e.date)
    if summary:
        print('events', len(data), round(time.time()-start, 2), flush=True)
    trials = []
    for d in depths:
        groups = {}
        for i, e in enumerate(data):
            if len(e.moves) <= d:
                continue
            player, opp, elo, rival, score = (
                e.b, e.w, e.be, e.we, -e.result) if d % 2 else (e.w, e.b, e.we, e.be, e.result)
            key = (player, e.moves[:d-1])
            groups.setdefault(key, {}).setdefault(e.moves[d-1], (i, opp, elo, rival, score))
        for (p, r), answers in groups.items():
            if len(answers) < minimum:
                continue
            trials.append(Trial(p, r, tuple(Answer(reply, data[i].moves[d], score, elo, rival, opp, data[i].speed,
                          data[i].moves[d+1:d+5], i) for reply, (i, opp, elo, rival, score) in answers.items())))
    if summary:
        print('trials', len(trials), round(time.time()-start, 2))
        roots = Counter(t.prefix for t in trials)
        print('root support | distinct people-roots | roots | siblings required | answer pairs recorded | players')
        for f in (1, 2, 4, 8, 12, 20, 40, 70, 100, 130):
            group = [t for t in trials if roots[t.prefix] >= f]
            nodes = {t.prefix+(a.reply,) for t in group for a in t.answers[:4]}
            amoves = {t.prefix+(a.reply, a.move) for t in group for a in t.answers[:4]}
            print(f, len(group), len({t.prefix for t in group}), len(
                nodes), len(amoves), len({t.player for t in group}))
        print('root', roots.most_common(15))
    return trials
