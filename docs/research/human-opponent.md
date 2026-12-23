# Can the opponent in an Engine Game play like a person?

A one-off measurement, 22 December 2026, before building the rated opponents (#195). Practice games are where a Player uses what they learned. An opponent that plays well and then throws a piece away at random gives them the wrong things to punish.

## Short answer

- **Maia-3, picking its move by the chances it gives each one, makes real players' mistakes**: as often, as big and in the same positions, from 800 to 2000. No Engine check for hopeless blunders is needed. Measured later from 400 to 800, with the opponents of 400 and 600: `low-ratings.md`.
- **The old levels were far too strong.** Simulated players from 1000 to 1900 scored 0 to 19% against Casual, the level most Players got.
- **Stockfish can be set to about the right strength, but not to the right mistakes**: at equal strength it plays the move a person played half as often as Maia-3 does.

## Against real moves

One move each from 3,268 Lichess games of November 2026 (blitz to classical, both players within 75 points of the rating, at least 30 seconds on the clock, move 5 or later). Maia-3 was trained on games up to July 2025. The app's Engine scored every legal move (depth 10), so all players are judged on the same positions with the same scores. The number is the winning chances given up per move, on the Grader's scale from 0 to 2.

| | 800 | 1000 | 1300 | 1600 | 1900 | 2000 |
| --- | --- | --- | --- | --- | --- | --- |
| **Real players** | **0.123** | **0.124** | **0.076** | **0.070** | **0.064** | **0.071** |
| Maia-3 as it comes | 0.125 | 0.104 | 0.078 | 0.078 | 0.073 | 0.082 |
| Maia-3's likeliest move | 0.074 | 0.058 | 0.044 | 0.045 | 0.049 | 0.058 |
| Old Beginner | | 0.091 | 0.090 | 0.094 | 0.099 | |
| Old Casual | | 0.044 | 0.044 | 0.042 | 0.051 | |
| Old Club | | 0.024 | 0.022 | 0.024 | 0.025 | |

The 95% range on a difference from the real players is about ±0.015.

The size of the mistakes, at 1300 (share of moves that give up at least this much):

| | 0.1 (Inaccuracy) | 0.2 (Mistake) | 0.3 (Blunder) | 0.5 | 0.8 | Same move as the person |
| --- | --- | --- | --- | --- | --- | --- |
| Real players | 21.4% | 10.3% | 5.6% | 2.5% | 0.8% | |
| Maia-3 | 22.4% | 10.8% | 6.1% | 2.7% | 0.7% | 42% |
| Old Beginner | 28.0% | 13.0% | 7.0% | 2.6% | 0.7% | 22% |
| Old Casual | 14.0% | 4.4% | 1.5% | 0.4% | 0.1% | 29% |

Whole games agree: Maia-3 against itself gives up 0.082 a move at 1300 and 0.085 at 1600, real games 0.089 and 0.079.

**Always playing the likeliest move doesn't work**: it plays far better than the people it copies, because nobody agrees with the crowd every time.

**Above 1300, Maia-3 is slightly too loose** (0.009 ± 0.006 too much from 1600 up). Raising the chances to a power (temperature 0.8) closes the gap, and a second, separate check agrees: a simulated 1300 then scores 11.6% (108 games) against a simulated 1900, where real players 600 points apart score 11.9% (498 games). At temperature 1 it scores 22.6%. So the temperature is 1 up to 1300 and falls to 0.8 at 1900.

## Stockfish, for when the desktop is away

Simulated players are Maia-3 at the rating, with the temperature above. Two things made the old levels stronger than they looked:

- **The Skill Level has a floor.** It picks its move from the search at depth Skill Level + 1, so Skill Level 0 plays the same at depth 1 as at depth 4, and that is about 1100. Going lower needs a slip: now and then any legal move.
- **It read the deep search made a moment earlier.** The app grades the Player's move with the same Engine, and what it found stayed in the Engine's memory. The weakened Engine now clears it first.

The settings the app uses, and what a simulated player of that rating scores against them:

| Opponent | Skill Level | Depth | Slip | Score (95% range) | Games |
| --- | --- | --- | --- | --- | --- |
| 800 | 0 | 4 | 6% | 48% (38 to 57) | 105 |
| 1000 | 0 | 4 | 2% | 53% (44 to 62) | 106 |
| 1200 | 0 | 4 | none | 52% (42 to 62) | 99 |
| 1400 | 1 | 4 | 1.5% | 49% (40 to 58) | 104 |
| 1600 | 2 | 4 | 1.5% | 56% (47 to 65) | 106 |
| 1800 | 3 | 5 | 1.5% | 50% (41 to 59) | 106 |
| 2000 | 4 | 6 | 1.5% | 49% (40 to 58) | 105 |

The settings were picked from earlier rounds of 50 to 88 games each; the table is a fresh round. One setting was changed after it: 1200 had a 1% slip and scored 66%, so it was played again without.

## Which strength to offer next

Simulated on 23 December 2026: players of a fixed strength against opponents 200 points apart, who win as often as the rating formula says. No draws, and nobody improves.

Without an account the first opponent comes from a rough level (300 points off on average). How often the opponent is within 150 points of the player, by rule:

| Moves by 200 after | Games 6 to 10 | Games 11 to 20 |
| --- | --- | --- |
| nothing (stays) | 44% | 44% |
| two wins or losses in a row | 65% | 66% |
| three in a row | 69% | 75% |
| **three more wins than losses, or losses than wins** | **71%** | **79%** |
| four more | 67% | 80% |

With an account the first opponent is right as far as the rating is. The rule and the rating are level when the player's strength in the app is 100 points off the rating (77% and 80% in games 11 to 20). At 150 off the rule is ahead (76% and 65%), and at 50 off it is behind (77% and 96%).

**Every finished game counts, helped or not.** Live Coaching is on by default and take-backs are part of it. Leaving those games out would leave most Players where they started. With help worth 100 to 300 points in some or all of the games, counting everything gave an even game (30 to 70% expected) more often than counting only games without help, in all nine cases tried: 71% against 62% when half the games had help worth 100 points, 70% against 33% when nine in ten had help worth 200. What help is really worth wasn't measured.

The rule only finds an opponent. It can't show progress: that takes about 200 games.

## Limits

- The simulated players are Maia-3 too. The checks against real moves, whole games and real results between ratings are what ties them to people.
- **The simulated players convert won positions less well than people**: 61% against 77% for the real players, in a separate measurement the same day. Against the Stockfish settings a real Player may score a little higher than the table says.
- No person has played these opponents for this measurement.
- Maia-3 doesn't resign, doesn't run short of time and doesn't know it repeats a position.
- The ratings are Lichess blitz. The app converts a chess.com rating (ADR 0011).
