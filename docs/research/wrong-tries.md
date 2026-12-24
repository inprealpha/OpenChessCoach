# What can be said after a wrong try in Second chances?

A one-off measurement, 24 December 2026, before the words after a wrong try changed. The plan, every position, every sentence and the scripts are kept outside the repository, with the project's evidence (`wrong-second-chance`).

## How

Fresh Lichess games of players rated about 800, 1200 and 1600. In each, the first two of the Player's own mistakes. At each, the likeliest wrong move by Maia-3 at the Player's rating, answered by the desktop. Why the move fails was written down first, from the position and the Engine's line. Then the old and the new words were read, mixed. A text has a fault when a Player who reads it still doesn't know why the move failed, or is told something beside the point. The mark was at most 8 of 40.

## What came out

| | Faulty of 40 | Words |
| --- | --- | --- |
| First sample, old words | 17 | 22.6 |
| First sample, new words, first version | 14 | 20.5 |
| Second sample, old words | 17 | 21.8 |
| Second sample, new words, second version | 7 | 21.4 |

The first version said what the reply takes, and no more "The Engine answers 9. dxc5". It missed, because most moves without a reason are answered by a quiet move. In most of these the best move wins a single pawn, or nothing is lost at all, and the app said neither.

One rule was added after the count: where the reply attacks the very piece that is lost, the words say that it is lost. It changed 3 of the 146 texts of both samples and the practice.

A move that works was named in 1 of the 80 texts, with the old words too: a king went to the same square from elsewhere. Such a move is kept back now as well.

## What the app does with it

In this order: the reasons it had; a piece that goes a few moves on, only when it stands on its square now; a trade that leaves the Player behind; what the reply takes; a pawn that was there to win; that nothing was lost and something better is there. Else only how the position changed.

## What it doesn't show

One reader, an AI, which also wrote the rules and could tell old from new by their form. "Misses a chance to win a pawn" is what the Engine's line shows; in 1 of the 40 it was not the main reason. Whether anyone finds the right move sooner was not measured.
