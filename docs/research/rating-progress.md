# What can a rating say about getting better?

A one-off measurement, 23 December 2026, before building "Your rating". Scripts and results are kept outside the repository, with the project's evidence (`rating-progress`). They hold no player's name.

## The games

- **2014 and 2015**, from the Lichess database: rated games slower than bullet of players with long histories. 18.1 million rows in 29,152 series (one player at one time control) for January to August 2015.
- **Today, Lichess**: 93 players drawn evenly over the ratings from games of October 2025, with their rated games since January 2024 (up to 1,200 each): 92,289 games, 98 series of 150 or more. One game usually moves these ratings 6 points; in 2015 it was about 9.
- **Today, chess.com**: 58 players met in October and November 2025, spread over the ratings, with their rapid and blitz games since the middle of 2024 or earlier: 254,142 games, 74 series. One game usually moves these ratings 8 points.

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

The app's own rule (`ratingStory`) was run on every tenth game of every series, each series counting once.

| | Of all days | Rating moved | 100 games later | 200 games later |
| --- | --- | --- | --- | --- |
| **Lichess**: better | 21% | +104 | −32 ± 7 | −45 ± 9 |
| slipped | 14% | −104 | +33 ± 8 | +51 ± 7 |
| no clear change | 56% | +10 | −3 ± 4 | −3 ± 6 |
| too early | 9% | | | |
| **chess.com**: better | 45% | +194 | −5 ± 7 | +5 ± 10 |
| slipped | 8% | −122 | +52 ± 7 | +89 ± 11 |
| no clear change | 34% | +27 | +27 ± 6 | +47 ± 10 |
| too early | 12% | | | |

On both sites a slip is partly undone. A rise is partly given back on Lichess only. The difference between the sites is one of drift: chess.com players rose 27 points in 100 games when nothing had been called. That is mostly newer accounts. Over a year, accounts less than a year and a half old rose 225 ± 50 on average (19 series), older ones 39 ± 27 (45 series), and Lichess players 15 ± 18 (66 series).

A change well past luck is surer than one just past it. Back past where it started 100 games later:

| Change, in times luck's reach | Lichess, better / slipped | chess.com, better / slipped |
| --- | --- | --- |
| 1 to 1.5 ("probably") | 21% / 14% | 6% / 24% |
| more than 1.5 | 4% / 7% | 2% / 18% |

## Falls

The deepest fall somewhere within any 100 games, from the best so far:

| | Half of players | One in four | One in ten |
| --- | --- | --- | --- |
| Lichess | 61 points | 80 | 113 |
| chess.com | 78 points | 104 | 135 |
| In steps of one game | 10 | 13 | 17 to 19 |

The app tells it in steps, 10 and 17 times what one game usually moves this Player, and that fits both sites. Simulated players who never change: half 55, one in ten 85, at a step of 5. Most of an ordinary bad spell is luck.

From 40 to 60 points below a recent best, the rating was 7 points higher 100 games later on Lichess and 16 on chess.com; from 80 to 120 below, 12 and 22.

## New accounts

A new account starts at 1500 whatever the player's strength. On 8,535 accounts of 2015, the start was 244 points (one standard deviation) from where they were at games 160 to 260. After 30 games it was 96, after 60 it was 78, after 100 it was 66. So when an account's first ten games move its rating much further than the twenty after them, the first 60 are left out. That is known after 31 games and stays so. Until December 2026 the first ten were compared with the latest hundred. On 1,500 older accounts of 2014, followed game by game, that took a verdict back from 7 in 100, and in 16 the number of games asked for rose after game 31. Now it is none and 1 in 500, with as many called better or worse. Of 1,500 new accounts 96 in 100 are still recognised, before it was 99.

## Not measured

- Whether the players of newer chess.com accounts got better or were first rated too low.
- Whether reading this changes what a Player does or feels.

## Measure again

When a site changes its rating rule: draw players from a recent month, fetch their rated games, and run `ratingStory` over each history. It takes seconds; fetching 60 players takes 20 to 40 minutes.
