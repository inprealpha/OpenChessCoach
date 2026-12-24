# What does a wrong Puzzle move lose?

A one-off measurement, 24 December 2026, before the app said more than "is not the move" after a wrong try at a Puzzle. The plan, scripts and every sentence are kept outside the repository, with the project's evidence (`reason-in-view-2026-12-24`).

## How

Two hundred of the app's Puzzles, drawn at random. At each, one wrong first move by Maia-3 at the Puzzle's own rating, with the right moves taken out. The words were settled on the first hundred and counted on the second. A search to depth 20 checked them.

## What came out

| Of the second hundred | |
| --- | --- |
| name what is lost or allowed: a piece, a mate, a threat, or how far behind the reply leaves the Player | 52 |
| say the best reply and that the Player is worse or losing | 15 |
| lose nothing on the board: the reply, and that the game is only level or a stronger move was there | 33 |
| name the Puzzle's move | 0 |

The mark was 70 that name what is lost. It can't be reached truthfully: a third of the wrong moves lose nothing, they only miss the chance. Of the 67 after which the Player stands worse, 52 say what is lost (78%).

The deeper search never disagreed by more than one step (level, worse, losing) about where the move leaves the Player, and by one step in 4 of 100. It had the reply among its first two in 93.

## What the app does with it

It says all of these. It does not say "misses a mate in 2" or "misses a chance to win a rook", as a Review does: at a Puzzle that tells the Player what to look for before they asked for a Hint.
