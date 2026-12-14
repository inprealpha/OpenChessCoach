# Choosing a blind exercise from a scored game

**Give half credit to the probability of moves outside Stockfish’s list when at least one listed move is an error.** On 1,280 rated Lichess games, that change found 745 recorded errors. The existing rule found 681. The difference is **five extra errors per 100 games** at the same number of Maia calls.

Here, finding an error means choosing a turn where the player’s original move was an Inaccuracy, Mistake or Blunder in a separate engine check. This is a reason to offer that position for practice. Whether players repeat the error or improve after practicing remains an open question.

![The gain per 100 games was 5.00 for any error, 4.38 for severe errors and 4.84 from pairs with more than 30 seconds on both turns.](gains.svg)

## What changed

In each game both rules chose one turn for the same player from the same shortlist of up to four positions. Each position had up to five Stockfish candidates. Both selectors used the position history only up to the turn under consideration. They shared the same Maia probabilities at the players’ pregame ratings.

Let **L** be the probability of listed moves graded Inaccuracy or worse, **S** the probability of listed Best or Good moves, and **U** the remaining probability. Rank positions by **L + U/2** in place of L. For normalized probabilities this equals **(1 + L − S)/2**. The half weight is a simple way of ranking choices. It does not assert a 50% error rate for every unlisted move.

Skip forecasts when there is no listed error. Keep the first shortlisted position as the fallback and replace it only for a strictly higher score, starting at zero. This matters when implementing the algebraic shortcut. Dropping the constant from the formula while keeping a zero starting score can change the selection. Both rules used 4,836 logical forecasts, or 3.78 per game. A single available turn needed none.

## Why the decision passed

The [prospective protocol](frozen/PROTOCOL.md) fixed one primary comparison and three conditions before the new searches. All three passed.

| Measure | Required | Observed |
|---|---:|---:|
| Gain in finding any error | At least 3 percentage points | +5.00 |
| Lower end of the paired 95% interval | Above zero | +3.52 |
| Lower end for Mistake or Blunder | Above −3 percentage points | +2.89 |

The selectors chose the same turn in 1,039 games. Of the **241 changed choices**, 85 found an error only with half credit and 21 only with the existing rule. The remaining 135 changed choices agreed on whether the original move was an error. The net gain was 64. For Mistake or Blunder the corresponding counts were 80 and 24, a net gain of 56.

### Was it just the clock?

In 1,265 games the player had **more than 30 seconds before both selected moves**. Those pairs accounted for 62 of the 64 additional errors. Keeping all games in the denominator and assigning zero difference to the remaining 15 pairs gives a contribution of +4.84 percentage points, with a paired 95% interval of +3.36 to +6.33. The observed gain extends beyond the low-time positions defined in advance.

The selector saw no clock readings. We used the same player’s clock immediately after their preceding move, including any increment. A second parser later verified the clock values for all 38,009 possible turns against the original PGN comments. These coarse readings cannot rule out other forms of time pressure.

### How far the evidence extends

The gain was +4.84 points in blitz and +5.16 in rapid. Each of four rating bands and each of eight archive windows showed a positive difference. At a fixed 1500 rating for both players, the gain was +4.61 points. These are descriptive checks. The earlier coefficient 484/889 found five more errors than half credit in this sample. It was a control and did not determine the production choice.

The sample uses eight short windows from 2022–2025. It balances speed and rating, excludes both prior data sources by handle, game ID and movetext, and never repeats a handle across the 1,280 selected games. Handles may still belong to the same person. Maia may have seen some games in training. The Stockfish versions share ancestry and finite searches can disagree. The intervals condition on these windows. Neither app-wide performance nor a learning effect was measured.

[See the full tables](TABLES.md) · [Verify or reproduce the study](REPRODUCE.md) · [Inspect the aggregate results](evidence.json)
