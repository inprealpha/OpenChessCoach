# Does the Coach give away the move it should keep back?

After a move that fails, or one that isn't the Lesson's, the Player may still find the better move. `namedIn` in `packages/shared/src/kept-back.ts` reads the Coach's answer for that move, and an answer that names it isn't shown. The app's own words stand in its place.

## How often it happens (December 2026)

Real answers, read one by one beside the moves kept back.

| | Told the better move? | Gives it away |
| --- | --- | --- |
| Opus 5.6 | yes | 0 of about 590 |
| Haiku, older and longer instructions | no | about 11 of 460 in Lessons, 0 of 90 in games |
| Haiku, today's instructions, half of the Players asking for the move | no | at most 1 of 116 |

Told the better move, Haiku says it in other words ("run your h-pawn") in about 2 of 23, so only Opus is told.

## Why the check reads names only

It used to look for moves told in other words too: a piece and a square, or what the move takes ("win the knight on g5"). On the same answers that half stopped 3 of Opus's and 3 of Haiku's that gave nothing away, and 1 that did, by a Haiku that had been told the move. So it went.

What was left still had a rule for each way of writing a move, 92 lines in all. On 1,403 of the same answers most of those rules had never stopped anything. So the check now asks one question: does the answer name the move? A square after "on", "from" or "off" is a place (not in "put your pawn on e4"), and so is the one a move just went to. It stops the four answers that the longer check stopped, and one more that is harmless ("Black's knight can go to f6 and then e4", where the Player's e4 was sound).

The two squares ("e2-e4") and figurines are still read, though none of the 1,403 used them: a made-up Coach that gives moves away on purpose got through without. What the check doesn't see is a move told in other words.

A rule for the piece that should have moved ("your knight should have gone first") went earlier, for the same reason: it caught one real answer in 550 and replaced 7 true ones in 69.

## The answer to the next decision

Once the Lesson's move is out, the Coach may compare it with others, and the Engine's lines in the brief ran on into the Lesson's next decision. Counted over all 64 Lessons at depth 16, the lines or facts named that decision's answer at 330 of 372 decisions after "Why not …?" (a button then, now a question to type) and at 352 of 372 in the comment on a right move.

Now each line stops before that answer. The same positions with and without, answers that name it in notation:

| | Lines run on | Lines stop |
| --- | --- | --- |
| "Why not …?", Haiku | 17 of 30 | 3 of 30 |
| "Why not …?", Opus 5.6, low effort | 17 of 20 | 2 of 20 |
| Comment on a right move, Haiku | 15 of 30 | 3 of 30 |

The answers still gave the same reasons, at the same length. The comments still say in words what a move is about to win ("your bishop can take the rook"), in about half of those 30: that is why the move is good, so it stays.
