# SPDX-License-Identifier: AGPL-3.0-or-later
"""Real opportunity denominators: choose at game ten, then look forward exactly twenty games."""
from replication import fetch, adjust
from bank import pull
from events import stream
from policy import Root, board
from collections import defaultdict
from functools import lru_cache
import json
import numpy as np


@lru_cache(maxsize=100000)
def as_uci(prefix, reply, move):
    return board(prefix+(reply,)).parse_san(move).uci()


def opportunity():
    db = pull('priors.jsonl')
    # The bank writer always writes all 139 January parent positions before any other position.
    roots = {r: Root(r, db) for r in list(db)[:139]}
    data = sorted((e for e in stream(12, source=fetch()) if e.speed in (
        'Blitz', 'Classical')), key=lambda e: e.date)
    people = defaultdict(list)
    for event in data:
        if len(people[event.w]) < 30:
            people[event.w].append((event, 0))
        if len(people[event.b]) < 30:
            people[event.b].append((event, 1))
    print('players', len(people), 'with ten games', sum(len(v) >= 10 for v in people.values()),
          'thirty', sum(len(v) >= 30 for v in people.values()), flush=True)
    sample = [v for v in people.values() if len(v) >= 30]
    results = defaultdict(list)
    for hist in sample:
        old = defaultdict(list)
        for j, (g, side) in enumerate(hist[:10]):
            for d in range(4+side, 11, 2):
                if len(g.moves) <= d:
                    continue
                r = g.moves[:d-1]
                if r in roots:
                    old[r].append((j, g.moves[d-1], g.moves[d]))
        candidates = []
        for r, observed in old.items():
            root = roots[r]
            known = {x[1] for x in observed}
            candidates_q = [z for z in root.common if z.r not in known and z.prob >= .05 and z.quiet]
            if not candidates_q:
                continue
            q = candidates_q[0]
            j, a, m = observed[-1]
            ambiguity = adjust(q, as_uci(r, a, m)).max() <= .5
            candidates.append((r, q, a, j, len(observed), known, ambiguity))

        def key(v):
            r, q, a, j, n, known, unc = v
            return (n*q.prob, n, j, -len(r), r)
        rules = dict(
            latest=[v for v in candidates if v[3] == 9],
            any=candidates,
            repeated=[v for v in candidates if v[4] >= 2],
            ambiguous=[v for v in candidates if v[6]],
            repeated_ambiguous=[v for v in candidates if v[4] >= 2 and v[6]],
        )
        for name, options in rules.items():
            if not options:
                continue
            r, q, a, j, n, known, unc = max(options, key=key)
            hits = []
            d = len(r)+1
            for future, (game, side) in enumerate(hist[10:30], 1):
                if d % 2 != side or len(game.moves) <= d or game.moves[:d-1] != r:
                    continue
                hits.append((future, game.moves[d-1]))
            flavors = {x[1] for x in hits}
            novel = [(future, reply) for future, reply in hits if reply not in known]
            direct = [future for future, reply in novel if reply == q.r]
            others = [future for future, reply in novel if reply != q.r]
            direct_first = (bool(novel) and novel[0][1] == q.r)
            results[name].append(dict(
                parent=bool(hits), old_exact=a in flavors, any_seen=bool(known & flavors),
                generated=bool(direct), new_other=bool(others), any_new=bool(novel), direct_first=direct_first,
                # A different unseen reply occurs before the user has a logged answer at the generated branch.
                transfer_before_direct=bool(novel) and not direct_first,
                both=bool(others) and bool(direct), uncertain=bool(unc), expected_q=q.prob,
                n_old=n, n_future=len(hits), n_unique=len(flavors),
                n_direct=len(direct), n_transfer=len(others), n_novel=len(novel),
            ))
    report = {'people': len(people), 'ten': sum(len(v) >= 10 for v in people.values()), 'thirty': len(sample)}
    for name, rows in results.items():
        report[name] = {'n': len(rows), 'offered_frac': len(rows)/len(sample), 'means': {k: float(np.mean([r[k] for r in rows])) for k in rows[0]},
                        'counts': {k: int(sum(r[k] for r in rows)) for k in rows[0] if isinstance(rows[0][k], bool)}}
        print(name, len(rows), report[name]['counts'])
    return report


if __name__ == '__main__':
    result = opportunity()
    with open('reach.json', 'w') as f:
        json.dump(result, f, indent=2)
