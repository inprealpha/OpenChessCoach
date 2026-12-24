# What do ordinary players score from a position?

A one-off measurement, 24 December 2026, before changing the percentage a Player reads (ADR 0032). Scripts, plan and full tables are kept outside the repository, with the project's evidence (`true-winning-chances`). The marks were written down before looking.

## Method

- **Games.** All rated blitz (3 to 8 minutes) and rapid (8 to 25) games on Lichess of two whole days that carry the site's evaluations, both players within 100 points of each other. 1 November 2026: 171,000 games, used to choose the formula. 1 October 2026: 178,000 games, used once to test it. Bots and abandoned games left out.
- **What is compared.** The number shown at every turn of a player, and after every move of theirs that lost a Mistake's worth or more, with what that player went on to score. Grouped by the number shown, ten groups of ten points, for each 200 points of rating from 800 to 1999, blitz and rapid apart. A group counts when at least 5% of the positions are in it.
- **Mark.** Change the number if it is off by 10 points or more where people often are. The new one may be off by 5 at most.

## The old number

Lichess's formula, shown minus scored, 1 November 2026, rapid:

| The number shown | 800 to 999 | 1200 to 1399 | 1800 to 1999 |
| --- | --- | --- | --- |
| 0 to 9%, own turn | -10 | -7 | -3 |
| 10 to 19%, own turn | -18 | -13 | -6 |
| 80 to 89%, own turn | +23 | +18 | +10 |
| 90 to 100%, own turn | +14 | +11 | +6 |
| 0 to 9%, after an own mistake | -30 | -24 | -18 |
| 10 to 19%, after an own mistake | -24 | -21 | -14 |

Blitz is 2 to 8 points worse in most of these.

## The new number

    curve(cp) = 1 / (1 + exp(-(2.1 + 0.36 × (rating - 1400) / 400) × cp / 1000))
    chances   = 5/8 × curve(after the last move) + 3/8 × curve(before it)

Evaluations stop at 15 pawns, and mates count as the Move Grades count them. Without a last move, or where the screen shows a position by itself (the Board, a game in progress), it is the curve alone.

On 1 October, groups more than 5 points off, and the worst one:

| | Groups over 5 | Worst |
| --- | --- | --- |
| Lichess's formula | 107 of 167 | 24 |
| One curve for everyone | 42 of 166 | 13 |
| A curve for each level | 33 of 168 | 9 |
| **The formula above** | **1 of 158** | **5.6** |

The one group over 5: blitz players of 1000 to 1199 after a mistake that leaves them at 60 to 69%.

Outside the ratings it was chosen on, the same day: 400 to 799, 8.8 points at most on 3,800 games; 2000 to 2399, 4.3; above 2400 up to 7. The app stops at 400 and 2400.

UNCHOSEN

## Does "decided" hide lost pieces?

200 games of 1 November that nobody had analysed, players from 800 to 1399, half blitz and half rapid, graded by the app's own code at a Review's depth. A Mistake or Blunder counts when the Engine's line leaves the player three points of material or more worse than the best line, or mated. Mark: in at least 1 game in 5 one is never mentioned because the game was decided.

In 15 of 200 games (18 moves). Nine were on the losing side, already eight pawns down or more; six on the winning side, where a mate was missed and the game won all the same. So the rule for key moments stays. In 42 games more than five Mistakes and Blunders were left, so that the cheapest weren't key moments: that is the limit of five (ADR 0004).

What the numbers look like beside a grade, at the 597 key moments: a Mistake takes off 4 points in the middle case (12 before), a Blunder 10 (26 before). Two in three Mistakes take off less than 5.

## Limits

- Lichess only. A chess.com rating is converted first, which is a guess below 500 (`low-ratings.md`).
- Opponents of about the same rating. The longer the time control beyond 25 minutes, the less it was looked at.
- It says what happens on average. It doesn't say what one Player will do.

## Measure again

When the Engine, or the depth of a Review, changes. Take a whole day of games, not the first hours: who plays differs by the time of day.
