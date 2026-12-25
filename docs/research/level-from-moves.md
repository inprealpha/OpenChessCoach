# Reading a Player's level from their games

Measured on 24 December 2026. Scripts and results are kept outside the repository, with the project's evidence (`level-from-games`). The marks were written down before looking.

Somebody without a linked rating picks one of three levels. A wrong pick is about 400 off. The old rule moved the opponent by 200 after three more wins than losses, and needed ten games to put that right. Now the app reads the level from the Player's own moves and results (`packages/shared/src/player-level.ts`).

## Do the moves tell?

672 settled Lichess rapid players, 600 to 1999, five slow games each. Half chose the settings, and the other half gave these numbers, once. How far the level is off, for the middle player:

| After two games | Old rule | Maia-3 reads the moves | Counting mistakes |
| --- | --- | --- | --- |
| Right pick | 120 | **103** | 150 |
| Wrong pick | 429 | **118** (105 to 134) | 302 |
| No pick, start at 1200 | 352 | 110 | 285 |

It works at every level: 91 off for 600 to 999, 121 for 1000 to 1399, 129 for 1400 to 1999. Asking Maia-3 at four ratings (400, 800, 1200, 1800) instead of ten passes the same marks.

## One rule for the opponent

Some people play moves that look 100 points stronger or weaker than their results, in every game. So the moves count for two games at most, and every result counts by the rating formula. Tried on 15 real games of each person. The results were simulated from their real rating, as if the app's help were worth nothing or 100 points. How often the game is even (35 to 65 points expected in 100 games), games 4 to 15, and how often the opponent changes:

| | Right pick | Wrong pick | Changes |
| --- | --- | --- | --- |
| Three more wins than losses | 58% | 38% | 15 to 20% |
| The moves alone | 43% | 41% | 8% |
| The moves, and three more wins than losses | 49% | 50% | 18 to 20% |
| **One reading of moves and results** | **64%** | **61%** | **8 to 9%** |
| The same without Maia-3, results alone | 58% | 51% | 15 to 17% |

With a linked rating the first guess is that rating, and it counts for more. On the half that chose the settings, the game is even 71% of the time when the rating is 100 off the Player's strength in the app (always following the rating: 67%, old rule: 62%). At 50 off, always following it is better (85% against 73%).

## At most 200 from one game to the next

After one game the reading can be 400 away from the last opponent, and the app once went from 1200 to 800 after a single draw. No teacher would. So since 25 December 2026 the opponent changes by at most 200. Tried on 160 of these players the same way, 15 games each:

| Even games | Right pick | Wrong pick | 400 or more off |
| --- | --- | --- | --- |
| Any step | 58% | 54% | 45% |
| At most 200 | 59% | 53% | 42% |
| Steps of 400 or more, in 100 changes, before | 12 | 24 | 32 |

Only somebody who picked wrongly by 400 or more loses by it: about half a game, the second or third. From the fourth on it is the same. The price is highest for somebody 600 or more below their pick: their second to fourth games are too hard, and 53% of 15 games are even instead of 59%. A step of 400 would cost them less, but it is the jump that looked wrong.

## Why the app still asks for a level

Because of the first game. Starting everybody at 1200 is 352 off, and a right pick is 120 off. Not asking is better only if about three in four people pick wrong. After one game the pick hardly matters.

## Limits

- These people play online, against a clock, for a rating. Somebody new to it may play differently.
- Nobody under 600 was in the sample.
- The results are simulated, the moves are real.
- A move helped by a Hint counts as the Player's own. One that was taken back counts as they first played it.
- The number moves by up to 55 points from one game to the next, so the app doesn't show it. It shows the opponent.

## Measure again

When Maia-3 changes, or when real Players' Engine Games are there to be measured.
