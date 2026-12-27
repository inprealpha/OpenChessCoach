# Rapid or blitz: which rating is Maia-3 given?

A one-off measurement, 27 December 2026. Until then a Player's blitz rating went first, even one from three games or from years ago: somebody rated 1078 in rapid was read as 536. What to expect and what to build was written down before any game was read. Scripts and results are kept outside the repository, with the project's evidence (`right-rating`).

**The rapid rating goes first, on both sites, settled or not.**

Everybody's last three rapid games of ten minutes or more. Maia-3 said how likely each of their moves is at the level their rapid rating gives, and at the one from their blitz rating. "Settled" is a rating deviation of 110 or less, which is what Lichess's `prov` means.

| | People | Moves | Rapid level minus blitz level, the middle | Gain in log-likelihood a move with rapid (95% range, by player) |
| --- | --- | --- | --- | --- |
| **Lichess, both settled** | 150 | 14,090 | +160 | **+0.024 (0.017 to 0.032)** |
| Lichess, blitz not settled | 100 | 8,844 | +120 | +0.027 (0.016 to 0.037) |
| Lichess, rapid not settled | 100 | 9,960 | +72 | +0.003 (−0.005 to 0.010) |
| **chess.com, both settled** | 150 | 14,970 | −58 | **−0.003 (−0.009 to 0.004)** |
| chess.com, blitz not settled | 100 | 9,797 | −56 | +0.027 (0.015 to 0.038) |
| chess.com, rapid not settled | 46 | 4,822 | −98 | −0.003 (−0.020 to 0.014) |

- On Lichess rapid is better at every level, and for 3 people in 4.
- On chess.com the two tables lead settled players to levels that fit about equally well.
- An unsettled rapid rating was expected to be worse than a settled blitz one. It isn't, so nothing asks whether a rating has settled.

## Limits

- These are rapid games. How somebody plays blitz is another question, and the app doesn't ask it.
- That Maia-3 finds a move likely stands in for a level. Nobody was asked whether the opponent feels even.
- The chess.com lists hold names from the start of the alphabet, and have no Americans or Indians.
- Whether an unsettled rapid rating is far off for a few people can't be told from 146.
