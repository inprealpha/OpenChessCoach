# A true reason, or nothing

A one-off measurement, 24 December 2026, to decide what a Review says about a move when neither the board nor the Engine's line shows a reason. The scripts, positions and verdicts are kept outside the repository, with the project's evidence (`reason-not-reply`).

## The question

Without a Coach, such a key moment said "White's best reply is 21. Kh1." In 40 key moments read as a player would, that was the only reason for 15, and 12 of those left the reader not knowing why the move failed. In one of them a forced checkmate had been missed. Is there something true and to the point to say there instead?

## Data

90 Lichess rapid games of November 2026, players rated about 800, 1200 and 1600, graded by the app at depth 16. Of 299 key moments, 88 had only the best reply as their reason.

The rules and the mark were written down first: a kind of reason stays if it is the real reason, or a full part of it, in 9 of 10 cases. The real reason was written from the position and the Engine's lines before the rule's sentence was looked at. One reader, an AI.

## What came out

| What to say instead | Cases | The real reason |
| --- | --- | --- |
| "Qe3 misses a forced checkmate that starts with Bc3+" | 3 | 3 |
| "Bxd6 attacks Black's rook on f8" | 30 | 11 at most |
| "Nxe7+ trades bishops while Black is behind" | 1 | 0 |

The attack is always true and mostly beside the point. Where the Engine's line confirms an attack, the app says so already. What is left are the cases where it doesn't.

On ordinary moves the Review asked "What changes if White plays Nf3 instead of Nc3?" where it had nothing to say: 1,877 of 5,419 moves. It gave no answer, and the app had no reason to ask. Under the better move it wrote "One reply to Nc3 is c5", which says no more.

## What the app does with it

- A missed checkmate of more than 3 moves is named with its first move only. Nobody has to follow it (`mates-players-find.md`): that it was there is the point.
- Otherwise it says nothing about why the move failed, and shows the better move with what that does, where the board shows it. In 41 of the 299 key moments the board shows neither, and only the two moves and their winning chances are left. A Coach has words for those.
- Ordinary moves with nothing to say show their grade and winning chances. "Compare moves" stays below.
