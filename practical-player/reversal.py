"""Measure how often an account can provide a screened reversed pair from two games."""

from itertools import product
from collections import defaultdict


def opportunities(d):
    return d[d.clean & (d.direction != 0)]


def challenge(a):
    return (1 - a.maia_A if a.direction > 0 else a.maia_A) >= 0.15


def pairs(d):
    result = defaultdict(list)
    for uid, g in opportunities(d).groupby("player"):
        for a, b in product(g[g.early].itertuples(), g[~g.early].itertuples()):
            if a.eco == b.eco or a.direction != -b.direction:
                continue
            result["opposite"].append((a, b))
            if a.piece != b.piece:
                continue
            result["same_target"].append((a, b))
            if a.attacker != b.attacker:
                continue
            result["same_attacker"].append((a, b))
            if challenge(a) and challenge(b):
                result["tempting"].append((a, b))
    return result


def key(x):
    return x.player, x.game, x.ply


def requested(d):
    return {key(z) for pair in pairs(d)["tempting"] for z in pair}


def describe(matches):
    return {
        k: dict(
            players=len({a.player for a, b in v}),
            earlier_miss=len({a.player for a, b in v if a.wrong}),
            pairs=len(v),
        )
        for k, v in matches.items()
    }


def validate(d, deep):
    selected = pairs(d)
    confirmed = pairs(deep)
    ok = {(key(a), key(b), a.direction) for a, b in confirmed["tempting"]}
    selected["confirmed"] = [
        (a, b) for a, b in selected["tempting"] if (key(a), key(b), a.direction) in ok
    ]
    return describe(selected)


def deeper_recheck(groups, d, high, engine, attacks, search):
    # Reuse the pre-response policy and reconstruct only the positions needed here.
    import pandas as pd
    import models

    required = requested(d)
    found = {
        key(item): item._asdict()
        for item in high.itertuples(index=False)
        if key(item) in required
    }
    lower = {
        key(item): item._asdict()
        for item in d.itertuples(index=False)
        if key(item) in required
    }
    remaining = {k[0] for k in required - set(found)}
    for i in sorted(remaining):
        for gi, n, b, sq, move, game, side, cap, tok in attacks(*groups[i]):
            k = (i, gi, n)
            if k not in required or k in found:
                continue
            new = lower[k].copy()
            new.update(search(engine, b, sq, tok, 18000))
            found[k] = new
    assert set(found) == required
    return models.targets(pd.DataFrame(list(found.values())))
