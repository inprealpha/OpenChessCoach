# Say that a mistake is common, and only when it is

A Player who goes wrong doesn't know whether they missed something others see or fell where most do. Books and coaches can't say either; Maia-3 and the Engine together can. We measured whether it is true before writing it anywhere (`docs/research/how-common-is-a-mistake.md`).

It is, in positions several players of one rating reached in 51 million games on Lichess: where the app says 5, 6 or 7 in 10, 52, 62 and 72 in 100 of the others went wrong too.

So we decided:

1. **"About 6 in 10 players at your level go wrong here too."** It stands beside the Player's own Mistake or Blunder, after the reason, in a Review and in a second chance that is over. Before that it would say that the Player went wrong, which a second chance keeps back (ADR 0019).
2. **Only where about half or more do.** That is about three mistakes in ten. Elsewhere the app is silent.
3. **It never says that few go wrong.** That is just as true: where the estimate was under one in ten, 6 in 100 did. But of six kinds of made-up player who read different wordings, the discouraged ones took every version of it as an insult, and a Player can do nothing with it.
4. **The estimate is corrected before it is said**, by one straight line fitted on half of the positions and checked on the other half. The highest group ran past its own words, so it says "At least 8 in 10".
5. **"Your level" is the Player's rating**, from the game or their account, else the level they chose. No number of theirs is shown that they didn't give.
6. **No Coach call.** Without Maia-3 on the desktop, nothing is said. The Coach isn't told either: it would repeat it.

This changes ADR 0019, point 3. That the Player held is itself a sign that a position is easier than its estimate, so the words there were too high: next to somebody who held, about a third of the others went wrong where it said "nearly half", and about half where it said "more than half" or "about three in four", however high the estimate. It now says that.

## Considered options

- **How many play the very same move.** Closer to what the Player did, but a mistake is seldom one move: others go wrong there in other ways, and the number is small even where nearly everybody fails.
- **Say it everywhere, with the number.** "About 1 in 10 go wrong here too" beside most mistakes is the discouraging sentence again.
- **Count real games instead of estimating.** Past the opening nearly every position is new: only the most common ones have been reached by enough players.

## Consequences

- The numbers hold for Maia-3 as it is, the Mistake threshold and the quick look that judges the moves. When one of them changes, they are measured again.
- Opening a mistake costs the desktop one guess and at most a few quick looks.
- Whether the sentence keeps anyone going isn't known. It was tried on made-up players only.
