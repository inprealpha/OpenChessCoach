# What do ordinary players score from a position?

A one-off measurement, 24 December 2026, before changing the percentage a Player reads. Scripts, plan and full tables are kept outside the repository, with the project's evidence (`true-winning-chances`). The marks were written down before looking.

## Method

- **Games.** All rated blitz (3 to 8 minutes) and rapid (8 to 25) games on Lichess of two whole days that carry the site's evaluations, both players within 100 points of each other. 1 November 2026: 171,000 games, used to choose the formula. 1 October 2026: 178,000 games, used to test it. Bots and abandoned games left out.
- **The app's own scale.** The app's Engine and Lichess's don't give the same evaluations. On 3,000 positions evaluated by both, the app says 0.92 where Lichess says 1.00, 1.44 for 1.86, 3.30 for 5.10 and 6.21 for 9.60. So each pair of evaluations, before and after a move, was turned into what the app's Engine says in positions like it.
- **What is compared.** The number shown at every turn of a player, and after every move of theirs that lost a Mistake's worth or more, with what that player went on to score. Grouped by the number shown, ten groups of ten points, for each 200 points of rating from 800 to 1999, blitz and rapid apart. A group counts when at least 5% of the positions are in it.
- **Mark.** Change the number if it is off by 10 points or more where people often are. The new one may be off by 5 at most.

## The old number

Lichess's formula on the app's evaluations, shown minus scored, 1 October 2026, rapid:

| The number shown | 800 to 999 | 1200 to 1399 | 1800 to 1999 |
| --- | --- | --- | --- |
| 10 to 19%, own turn | -7 | -4 | +2 |
| 80 to 89%, own turn | +10 | +7 | +1 |
| 90 to 100%, own turn | +7 | +4 | +2 |
| 0 to 9%, after an own mistake | -14 | -9 | -5 |
| 10 to 19%, after an own mistake | -15 | -12 | -7 |
| 20 to 29%, after an own mistake | -13 | -10 | -6 |

Blitz is up to 5 points worse in most of these. On 1 November the worst was 24.

## The new number

    curve(cp) = 1 / (1 + exp(-(3 + 0.5 × (rating - 1400) / 400) × cp / 1000))
    chances   = 0.65 × curve(after the last move) + 0.35 × curve(before it)

Evaluations stop at 10 pawns, and mates count as the Move Grades count them. Without a last move, or where the screen shows a position by itself (the Board, an Engine Game), it is the curve alone.

On 1 October, groups more than 5 points off, and the worst one:

| | Groups over 5 | Worst |
| --- | --- | --- |
| Lichess's formula | 89 of 198 | 15 |
| One curve for everyone | 48 of 185 | 10 |
| A curve for each level | 33 of 177 | 9 |
| **The formula above** | **1 of 165** | **5.6** |

The one group over 5: blitz players of 1000 to 1199 after a mistake that leaves them at 60 to 69%.

Outside the ratings it was chosen on, the same day: 400 to 599, 5.6 points at most on 560 games; 600 to 799, 4.0; 2000 to 2399, 4.0; above 2400 up to 7. The app stops at 400 and 2400.

On 9,600 games of 1 October that nobody had analysed, one random move each, with the app's own Engine at a Review's depth and nothing converted, the groups are pooled over all levels, because they are smaller. In brackets the 95% interval.

| The number shown | Own turn: old | Own turn: new | After an own mistake: old | After an own mistake: new |
| --- | --- | --- | --- | --- |
| 0 to 9% | -4 (±2) | | -10 (±7) | |
| 10 to 19% | -7 (±3) | +1 (±3) | -11 (±7) | -3 (±10) |
| 20 to 29% | -9 (±4) | -5 (±4) | -13 (±7) | +6 (±7) |
| 30 to 39% | -2 (±4) | -4 (±4) | -7 (±7) | +1 (±6) |
| 40 to 49% | +1 (±2) | +1 (±2) | -4 (±9) | -2 (±6) |
| 50 to 59% | +3 (±2) | +2 (±2) | +3 (±9) | +6 (±8) |
| 60 to 69% | +6 (±4) | +2 (±4) | +4 (±13) | +9 (±10) |
| 70 to 79% | +12 (±4) | +4 (±4) | | |
| 80 to 89% | +10 (±3) | +4 (±3) | | |
| 90 to 100% | +8 (±3) | +3 (±3) | | |

No group of the new number is over 5 for certain, four of the old one's are. After a mistake these games are too few to say more than that the new number isn't far off. The place to watch is the same as above: a mistake that still leaves the player ahead, where the number may be too high.

## Where opponents don't miss the reply

Added on 28 December 2026, after a player read "96% to 36%" beside a queen given to a lone king. The 35% of the position before is right on average. It is too much where the reply is plain. All games of 1 September 2026 (175,000 with evaluations, one in two used here) and of 1 August 2026 (164,000), the same choice of players, evaluations turned into the app's own. Every move that lost a Mistake's worth or more. The rule was chosen on September's games and tested on August's.

| After the move the opponent can | Moves (August) | Scored | With 35% of before | Without it |
| --- | --- | --- | --- | --- |
| simply take a rook or the queen | 45,158 | 27.9% | 37.5% | **27.8%** |
| mate at once | 12,464 | 9.4% | 22.3% | **9.4%** |

- **Rule.** There the position after the move counts alone. "Simply take": the cheapest piece that can legally take it, and what it is worth, less the taker's worth where that can be taken back, is a rook or more. It is 7 or 8 in 100 of these moves.
- Groups more than 5 points off, over all the mistakes: 5 of 60 before, 2 of 62 with the rule.
- **Not for a knight or bishop** (September): the number is 4 points too high with the 35%, and 3 to 4 too low without it.
- On the 9,600 unanalysed games above, with the app's own Engine, the rule applies to 92 mistakes. Players scored 12% (±6). The number said 29% and says 17% with the rule.

## Does "decided" hide lost pieces?

200 games of 1 November that nobody had analysed, players from 800 to 1399, half blitz and half rapid, graded by the app's own code at a Review's depth. A Mistake or Blunder counts when the Engine's line leaves the player three points of material or more worse than the best line, or mated. Mark: in at least 1 game in 5 one is never mentioned because the game was decided.

In 15 of 200 games (18 moves). Nine were on the losing side, already eight pawns down or more; six on the winning side, where a mate was missed and the game won all the same. So the rule for key moments stays. In 42 games more than five Mistakes and Blunders were left, so that the cheapest weren't key moments: that is the limit of five.

What the numbers look like beside a grade, at the 597 key moments: a Mistake takes off 6 points in the middle case (12 before), a Blunder 14 (26 before).

## Limits

- Lichess only. A chess.com rating is converted first, which is a guess below 500 (`low-ratings.md`).
- Opponents of about the same rating. The longer the time control beyond 25 minutes, the less it was looked at.
- It says what happens on average. It doesn't say what one Player will do.

## Measure again

When the Engine, or the depth of a Review, changes. Take a whole day of games, not the first hours: who plays differs by the time of day. Never take the site's evaluations as they are. The first formula here was chosen that way, and only the check with the app's own Engine showed that it was up to 10 points too mild.
