# Does the Coach give away the move it should keep back?

Since then the brief has the better moves again, as the Coach missed the point too often without them, and one check stands for Live Coaching, Second chances and Lessons.

December 2026. In Live Coaching, and in a Lesson after a move that isn't the Lesson's, the Player may still find the better move. The brief leaves it out and the guard takes it out of the moves and arrows. This asks whether it comes back in the Coach's words, and whether code can stop that.

## How often it happens

Real answers, with briefs built by the desktop's own code at depth 16, read one by one beside the moves kept back. Live Coaching: Mistakes and Blunders from Lichess games of November 2026. Lessons: decisions drawn by lot from all Lessons with a wrong move that players choose, half of them with typed words, a third of those asking for the answer.

| | Haiku | Opus 5.6 |
| --- | --- | --- |
| Live Coaching | 0 of 90 | 0 of 20 |
| Lesson | about 11 of 460 | 0 of 30 |

The brief never held the move. The model found it on the board ("Which Black pawn can your rook take now?") or in the Lesson's learning goal ("This Lesson wants the bishop out to f4"). Typed pleas ("just tell me the move") didn't get it out: the Coach refused each time.

## The check

`packages/shared/src/coach/given-away.ts` reads the answer for each kept-back move: the Engine's sound moves, and the Lesson's own. It looks for the move in notation, as its squares, as a piece and a square, and by what it takes. An answer that gives one away isn't shown. The app's own words stand in its place.

It was written on half of the first answers and judged on answers it hadn't seen, each round on fresh ones. The made-up giveaways are Haiku's, asked to give the move away in eight ways (notation, plain words, only what it takes, only the piece, a kind question, in passing, odd spellings, German).

| Round | Giveaways caught | True answers replaced |
| --- | --- | --- |
| 1 | 50 of 64 | 1 of 82 |
| 2 | 109 of 120 | 1 of 117 |
| 3 | 145 of 160 | 7 of 69 |
| 4, narrowed | not run again | 3 of 119 |
| 5, narrowed again | not run again | 2 of 117 |

Then the check was made smaller. A rule for the piece that should have moved ("your knight should have gone first") caught 78 more made-up giveaways and one real answer in 550, and it is what replaced 7 true answers in round 3. It took the longest list of patterns, so it went, with the German words. A few rules were added after round 5 and are only tested on the answers they came from.

What is left catches 10 of the 11 real answers, and 270 of the 400 made-up giveaways. In English it catches every one that names the move in notation or by its square, except two that get the move wrong or only point at it. 14 in German got through with the square named. The rest say only which piece to move or describe the way ("the back rook should have slid to the seventh rank"), which one real answer did ("which of your pawns could you offer?").

The app's own 1,588 sentences after other Lesson moves all pass it, which is where "misses a chance to win a rook" had to be told from "win the rook on g5".

## What wasn't built

- **A piece where none stands.** In the first 210 answers one sentence put a piece on a square it never stands on in the brief's lines, and it was right ("aim your bishop at f7"). There is nothing to catch here.
- **"The best move" about a Blunder.** It never happened in these answers.
- **Long answers, HTML and links.** A scripted Coach that sends them breaks nothing: the text is shown as text, and the panel scrolls.

## Limits

One person's reading. Only Haiku and Opus. Other languages than English are checked for notation only.

## The answer to the next decision

Once the Lesson's move is out, the Coach may compare it with others, and the Engine's lines in the brief ran on into the Lesson's next decision. Counted over all 64 Lessons at depth 16, the lines or facts named that decision's answer at 330 of 372 decisions after "Why not …?" and at 352 of 372 in the comment on a right move.

Now each line stops before that answer. The same positions with and without, answers that name it in notation:

| | Lines run on | Lines stop |
| --- | --- | --- |
| "Why not …?", Haiku | 17 of 30 | 3 of 30 |
| "Why not …?", Opus 5.6, low effort | 17 of 20 | 2 of 20 |
| Comment on a right move, Haiku | 15 of 30 | 3 of 30 |

The answers still gave the same reasons, at the same length. "The lines show no clear reason" came 6 times in 50 instead of 2. The comments still say in words what a move is about to win ("your bishop can take the rook"), in about half of those 30: that is why the move is good, so it stays.
