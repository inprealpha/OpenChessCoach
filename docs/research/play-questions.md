# What can a Player's games say about them?

A one-off measurement, 23 December 2026, before building Play questions (#248). Scripts and results are kept outside the repository, with the project's evidence (`learns-its-player`).

## How far players really differ

Lichess database, July to October 2014, both players rated, slower than bullet for the moves and any speed for results. A player's games are split in two halves by turn. What the halves share is the true difference between players; the rest is luck.

**Results**: 10,788 players with 150 games or more, 7.1 million of their games. The score is compared with what the ratings predict, `1 / (1 + 10^(-(0.845 × difference ± 10.7) / 400))`, White's first move being the 10.7.

| | True spread (one standard deviation, points in 100 games) |
| --- | --- |
| With Black | 2.1 |
| Within an hour of a loss | 1.6 |
| From the sixth game of a sitting on | 1.8 |
| By time of day | 1.5 to 2.0 |
| By opening | 2.0 to 2.2 |
| Against players 100 or more above | 3.1 |
| In games past move 40 | 9.2 |

A single game's score varies by 45 points around what the ratings predict, so 100 games on each side leave a gap of 6 points by luck alone.

**Moves**: 9.2 million decisions of 925 players, from the evaluations Lichess stored. A mistake gives up 0.2 of winning chances or more. "How many times as often" is on a log scale.

| | True spread | Luck, against a coin toss per mistake |
| --- | --- | --- |
| In the first 10 moves | 0.31 | 1.27 |
| In the middlegame | 0.16 | 1.62 |
| In endgames (30 points of material or less) | 0.10 | 1.53 |
| While clearly worse (below −0.35) | 0.20 | 1.20 |
| Right after a mistake of one's own | 0.12 | 1 |
| Right after the opponent's mistake | 0.15 | 1 |
| Leaving something to be taken, as a share of all moves (4,251 players, 470,000 games) | 0.235 | 1.24 |
| Points from won games (winning chance 0.7 or more) | 8.1 in 100 games | |

## What is typical, by this app's Engine

The Engine's quick look (depth 10) isn't Lichess's analysis: over the same 313 games it saw less than half as many mistakes per move in endgames and in worse positions, because it counts more lost positions as still open. So what is typical was fitted on 1,994 games spread evenly from 1000 to 2200, both players in the same band of 200, looked through by the app itself, counting moves while the winning chance was between −0.7 and 0.7.

| | At 1500 (log) | Per 100 points |
| --- | --- | --- |
| In the first 10 moves | −0.926 ± 0.036 | −0.103 |
| In the middlegame | 0.757 ± 0.028 | 0.036 |
| In endgames | −0.116 ± 0.034 | 0.028 |
| While clearly worse | −0.425 ± 0.041 | 0.044 |
| Right after a mistake of one's own | 0.871 ± 0.029 | 0.028 |
| Right after the opponent's mistake, against quiet moves | 1.506 ± 0.022 | 0.060 |
| Leaving something to be taken, share of moves (measured again, below) | −3.290 | −0.094 above 1000, −0.173 below |
| Points from won games | 0.803 | 0.020 |

Leaving something to be taken was measured again the same day, on 1,630 games of November 2026 from 400 to 2200 (`low-ratings.md`). The first numbers, −3.280 and −0.155, came from games of 2014 and were off by more than a fifth both above 1800 and around 1000. The other rows held.

## Do the answers hold?

The rule was given a player's first 100 games, then all their later ones, each with what is typical for the evaluations used (Lichess's).

- **Questions about results** (400 players, seven questions): Black, after a loss, late in a sitting, time of day, openings and stronger opponents were never answered with a difference, by the first 100 games or by the later ones. Long games were, for 54 players.
- **Won games, the first 10 moves and long games** (400 players): 268 answers named a difference. The later games said the same in 117, "too early" in 100, no difference that matters in 47, and the opposite in 4.
- **Leaving something to be taken** (636 players): 153 answers named a difference. The later games said the same in 100, "too early" in 25, no difference in 28, and the opposite in none. After only 20 games (1,643 players), 154 answers named one; 2 were reversed.

## Would something cleverer do better?

322 questions about results of real players, answered from their earlier games and scored against their later ones (mean squared error in points, × 10,000; lower is better).

| | Error |
| --- | --- |
| The plain counts | 155.9 |
| Haiku, given the counts and what was expected | 36.6 |
| Sonnet, the same | 33.5 |
| Assuming no difference | 25.7 |
| **Counting from what is typical (what the app does)** | **23.6** |

## Measure again

When the Engine, its quick depth or the Mistake threshold changes: run `EngineService.sweep` and `turnsIn` over about 2,000 rated games spread over the ratings, and fit each kind of move against the rest with the rating as a slope. Expect about 10 minutes on four cores.
