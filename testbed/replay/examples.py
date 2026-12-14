# SPDX-License-Identifier: AGPL-3.0-or-later
"""Find quiet, non-forcing examples where one ordinary answer can change a safe future preference."""
from collections import Counter
from policy import Root
from guard import Screen, pick
from replication import adjust
from prospective import options
from bank import pull


def quietmove(ctx, m):
    move = ctx.board.parse_uci(m)
    return not ctx.board.is_capture(move) and not ctx.board.gives_check(move)


def search():
    db = pull('priors.jsonl')
    roots = {r: Root(r, db) for r in list(db)[:139]}
    screen = Screen(pull('sf-24000-6.jsonl'), pull('legal-90000.jsonl'))
    good = []
    hazards = []
    for root in roots.values():
        projected = [z for z in root.common if z.prefix in screen.strong and screen.ordinary(z) and z.prob >= .025]
        for a in projected:
            if a.prob < .05:
                continue
            opts = options(root, a)
            if not opts:
                continue
            q = opts[0]
            if q not in projected:
                continue
            for origin in sorted(screen.safe(a)):
                if a.maia[a.index[origin]] < .05 or not quietmove(a, origin):
                    continue
                p = adjust(q, origin)
                ambiguous = p.max() <= .5
                eligible = [u for u in sorted(screen.safe(q)) if p[q.index[u]] >= .05 and quietmove(q, u)]
                for target in projected:
                    if target is a or target is q:
                        continue
                    goodmoves = screen.safe(target)
                    if not goodmoves:
                        continue
                    naive = pick(target, goodmoves, adjust(target, origin))
                    for u in eligible:
                        choice = pick(target, goodmoves, adjust(target, origin, u))
                        quality = (min(a.prob, q.prob, target.prob) *
                                   min(p[q.index[u]], a.maia[a.index[origin]]))**.5
                        example = (round(quality, 5), root.p, a.r, origin, q.r, u, target.r, naive,
                                   choice, round(p.max(), 3), round(target.prob, 3), round(q.prob, 3))
                        if choice != naive and len(eligible) >= 2 and ambiguous and quietmove(target, choice) and quietmove(target, naive):
                            good.append(example)
                        if u == origin and origin in screen.risk(target):
                            hazards.append(example)
    for label, rows in [('personal', good), ('risk', hazards)]:
        used = Counter()
        selected = []
        for rec in sorted(rows, reverse=True):
            if used[rec[1]] >= 2:
                continue
            used[rec[1]] += 1
            selected.append(rec)
        print(label, len(rows))
        for rec in selected[:12]:
            print(rec)


if __name__ == '__main__':
    search()
