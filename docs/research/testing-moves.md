# Which of several good moves works best against people

Measured in December 2026, for ADR 0024. All games are public Lichess games of the first week of October 2026 with the site's own Stockfish evaluations, 5 minutes or longer, both players rated 800 to 1900, one position from each game and nothing from the first seven moves.

## The measure

For each sound move in a position (within 5 points of winning chance of the best, on a scale of 0 to 100):

- **The opponent's danger**: what their next move costs them on average. Maia-3 at their rating says how often each answer is played, Stockfish what it costs.
- **The Player's own danger** one move later, the same way, after the opponent's two likeliest answers.
- **What the move is worth**: Stockfish's winning chance after it, plus 0.85 times the opponent's danger, less 0.6 times the Player's own.

The two weights come from a first sample of 3,797 positions. The formula and these three tests were then fixed before looking at a second one, of 6,248 positions:

| Test | Result |
| --- | --- |
| Among the sound moves of one position, a move worth 1 point more gives at least half a point more in the final result, and surely more than none | 0.84 ± 0.22 |
| It adds to simpler measures: the threat's size, the number of good answers, checks, captures | Yes, for the result (t = 2.8) and three moves later (t = 6.3). They add nothing to it |
| Where its pick isn't Stockfish's, those who played it did better three moves later than those who played Stockfish's | +3.0 ± 0.9 points against −1.3 ± 0.7 |

(± is one standard error.)

## How often, and how much

In the second sample, 21% of the choices between sound moves had one that was clearly best by this measure. 46% of the players played it. Against those who played another sound move there, they were 11 ± 2 points of winning chance better off three moves later, and scored 7 ± 3 points more in 100 games.

Players rated 800 to 1000 played the best move by this measure 36% of the time, and players over 1800 38%.

## How many go wrong

The app rounds to "6 in 10" from the share it expects, corrected by what happened. We ran the app's own code on 3,443 sound moves that were really played, and counted how often the opponent's answer cost 10 points or more by Lichess's evaluation:

| Expected to go wrong | Expected on average | Did go wrong | Moves |
| --- | --- | --- | --- |
| under 5% | 0% | 8 ± 1% | 2,151 |
| 5 to 20% | 11% | 20 ± 2% | 625 |
| 20 to 30% | 25% | 32 ± 3% | 201 |
| 30 to 40% | 35% | 40 ± 4% | 126 |
| 40 to 50% | 45% | 49 ± 5% | 96 |
| 50 to 70% | 60% | 52 ± 5% | 119 |
| over 70% | 85% | 75 ± 4% | 125 |

The correction in `inTen` is a straight line through these.

## What a Review finds

The app's own code found a question in 24 of 40 games. Looking took 13 seconds a game on average on one processor core, with three such searches running at once. In 8 of the 24 the Player had played the hardest move themselves, and 5 of those 8 opponents went wrong.

## Measuring again

Do this when the Maia model, the Engine or its quick look changes. Take games with evaluations from [database.lichess.org](https://database.lichess.org), and for each sound move that was played compare `answersOf` (`packages/shared/src/testing-move.ts`) with whether the answer cost 10 points or more. The line is right when each row of the table above matches within its error.

## Not tested

- Whether being asked makes a Player choose better.
- Whether the share holds for the one example a Review picks, which is its most striking one and so a little likelier to be overrated.
- Bullet games, and players under 800 or over 1900.
