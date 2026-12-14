# SPDX-License-Identifier: AGPL-3.0-or-later
"""Predict move choices on one verified position from two tables, using only Python's standard library.

Supply all legal SAN moves. Count only previous visits by the side whose next move
is being predicted. The reference counts must exclude this player's own choices.
The rule was tested on White's fourth move in a small collection of openings.
It estimates play frequency and has no information about move quality.
"""
from numbers import Integral

PRIOR_STRENGTH = 1.4071447148778613


def predict(legal_moves, other_counts, player_counts):
    """Return SAN to probability, ordered by decreasing probability then SAN."""
    moves = tuple(legal_moves)
    if not moves or not all(isinstance(m, str) and m for m in moves) or len(set(moves)) != len(moves):
        raise ValueError('Provide a nonempty list of unique legal move names.')
    for counts in (other_counts, player_counts):
        if set(counts).difference(moves):
            raise ValueError('All counted moves must be legal on this position.')
        if any(isinstance(n, bool) or not isinstance(n, Integral) or n < 0 for n in counts.values()):
            raise ValueError('Each move count must be a nonnegative integer.')
    reference = sum(other_counts.values()) + .1 * len(moves)
    denominator = sum(player_counts.values()) + PRIOR_STRENGTH
    answer = {}
    for move in moves:
        p = (other_counts.get(move, 0) + .1) / reference
        answer[move] = (player_counts.get(move, 0) + PRIOR_STRENGTH * p) / denominator
    return dict(sorted(answer.items(), key=lambda item: (-item[1], item[0])))
