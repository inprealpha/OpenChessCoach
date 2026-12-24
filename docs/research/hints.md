# Hints: the Coach's or the app's own?

December 2026. Decision: the app gives every Hint itself (ADR 0009).

## What was compared

40 new positions at a time from games Maia-3 played against itself, each one just before a Mistake or Blunder. For each, what a good Hint should point at was written down first. Then the Coach's Hint (Haiku, as in the app) and the app's own were read. A Hint is faulty when it is false, points at something that isn't what makes the best move good, is so general that it fits any position, or gives the move away. The mark for the app was at most 6 faulty of 40, set beforehand.

| Set | The Coach, faulty of 40 | The app, faulty of 40 | |
| --- | --- | --- | --- |
| 1 | 21 | 25 | As they were. The app knew only checks and captures |
| 2 | 21 | 8 | One new instruction for the Coach. The app now also says what a quiet move goes after or stops |
| 3 | not read | 2 | It now also says which piece needs support |

The rules were changed only between sets, so each set was new to the version read on it.

On set 1 the Coach gave the move away 10 times ("Advance your d-pawn so it attacks both at once"), said only "Look at every check, capture and threat" 9 times and was false twice. On set 2, 15 of its 21 were only that general sentence, 5 of them because it took too long on a busy machine.

The same rules were then read on 45 Puzzles and 25 Lesson decisions, and a test checks that no bundled Puzzle's Hint names the square the answer goes to.

## What this doesn't show

One reader, an AI, looked for faults, knew whose Hint was whose, and also wrote the app's rules. Nobody measured whether a Hint helps a Player find the move or learn from it. The Coach was read on Haiku, the model the app used for Hints, not on a larger one.
