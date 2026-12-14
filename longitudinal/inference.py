# SPDX-License-Identifier: AGPL-3.0-or-later
"""Point estimates and dyadic cluster uncertainty for games sharing accounts."""
from collections import defaultdict
import numpy as np


def interval(games, estimate, influence):
    """Sandwich estimate using overlap in either color, with unordered-pair correction.

    For each linearized game contribution s, sum s within each account, square,
    and sum over accounts. This counts any pair of games sharing two accounts twice.
    Subtract the analogous sum for unordered pairs once, including diagonal terms.
    """
    accounts, pairs = defaultdict(float), defaultdict(float)
    for g, s in zip(games, influence, strict=True):
        assert g.white != g.black
        accounts[g.white] += s
        accounts[g.black] += s
        pairs[min(g.white, g.black), max(g.white, g.black)] += s
    cross = sum(x * x for x in accounts.values())
    v = float(cross - sum(x * x for x in pairs.values()))
    # A finite-sample dyadic sandwich need not be positive.
    if v < -1e-13:
        return dict(estimate=float(estimate), ci95=None)
    width = 1.959963984540054 * np.sqrt(max(v, 0))
    return dict(estimate=float(estimate), ci95=[float(estimate - width), float(estimate + width)])


def mean_score(games, x):
    x = np.array(x, dtype=float)
    return interval(games, x.mean(), (x - x.mean()) / len(x))


def first(games, key=lambda g: g.white):
    mapping = {}
    for g in games:
        mapping.setdefault(key(g), g)
    return list(mapping.values())
