# What can a rating say about getting better?

A one-off measurement, 23 December 2026, before building "Your rating" (ADR 0025). Scripts and results are kept outside the repository, with the project's evidence (`rating-progress`). They hold no player's name.

## The games

- **2014 and 2015**, from the Lichess database: rated games slower than bullet of players with long histories. 18.1 million rows in 29,152 series (one player at one time control) for January to August 2015.
- **Today**: 60 players drawn evenly over the ratings from games of October 2025, with their rated games since January 2024 (up to 1,200 each): 60,245 games, 61 series of 150 or more. One game usually moves these ratings 6 points; in 2015 it was about 9.

## How far luck moves a rating

Players whose strength never changes were simulated with the site's rating rule. After `n` games, with `step` the points one game usually moves the rating, the drift has a standard deviation of

`18 × √(step × (1 − e^(−0.00268 × step × n)))`

It levels off, because a rating that has drifted too high meets opponents who bring it down. At a step of 5 that is ±70 points nine times in ten from about 200 games on. The display then calls 6 unchanged players in 100 better and 6 worse.

| Real gain, step 5 | Noticed over 100 games | Over 200 games |
| --- | --- | --- |
| 100 points | 39% | 54% |
| 150 points | 64% | 82% |
| 200 points | 83% | 95% |

For comparison, the mistake trend it replaces needed 272 games on each side to notice 150 points, against 79 for results.

## Is there a better number than the site's own?

No. Against the change in later results, the correlation was 0.48 for the site's own rating and 0.52 for the best of the averages, fading weights and performance ratings tried (2015, 180 days), and 0.93 against 0.92 on today's players. A second number beside the rating a Player knows isn't worth that.

## How much of a change is real

In 2015, 14 to 33% of what a rating did over 30 to 180 days showed again in later results. For today's players it was about 40% over a month, and up to 90% over a year or more. So a year is compared.

## What the display says, on today's players

The app's own rule (`ratingStory`) was run on every tenth game of the 61 series, each player counting once.

| | Of all days | Rating moved | Rating 100 games later | 200 games later |
| --- | --- | --- | --- | --- |
| Better | 23% | +105 | −34 ± 8 | −41 ± 12 |
| Slipped | 13% | −102 | +27 ± 13 | +48 ± 8 |
| No clear change | 55% | +2 | +5 | +6 |
| Too early | 9% | | | |

So about a third of a called change goes again. A big change is surer than one just past luck:

| Change, in times luck's reach | Back past where it started 100 games later |
| --- | --- |
| 1 to 1.5 | 24% (better), 19% (slipped) |
| 1.5 to 2 | 6%, 12% |
| more than 2 | 0%, 0% (26 series) |

## Falls

Somewhere within any 100 games of today's players, half fell 59 points or more from their best so far, one in four 78, one in ten 107. That is 10, 13 and 18 steps. Simulated players who never change: half 55, one in ten 85. Most of an ordinary bad spell is luck.

From 40 to 60 points below a recent best, the rating was 7 points higher 100 games later; from 80 to 120 below, 20 points higher.

## New accounts

A new account starts at 1500 whatever the player's strength. On 8,535 accounts of 2015, the start was 244 points (one standard deviation) from where they were at games 160 to 260. After 30 games it was 96, after 60 it was 78, after 100 it was 66. So when an account's first games move its rating much further than its later ones, the first 60 are left out.

## Not measured

- chess.com histories: how far a game moves a rating there, and whether the band holds.
- Whether reading this changes what a Player does or feels.

## Measure again

When Lichess changes its rating rule, or chess.com histories can be read: draw players from a recent month, fetch their rated games, and run `ratingStory` over each history. It takes a second for 60 players; fetching them takes 40 minutes.
