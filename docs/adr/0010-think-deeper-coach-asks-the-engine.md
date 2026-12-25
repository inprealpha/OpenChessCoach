# The Coach can ask the Engine while it answers

The brief covers the position, the best moves, the move under discussion and the replies to it (ADR 0009). A Player often wants more: what an alternative leads to two moves later, or why the natural move fails. Without more facts the Coach says nothing about these, or works the chess out itself, which ADR 0002 forbids.

So the Coach gets one tool, `ask_engine`. It names a position by a line of moves from the brief's position, and one move there if it likes. The desktop's Engine answers in the words of a brief: the best moves with their Move Grades, lines, `does` and `result` (`packages/shared/src/coach/engine-tool.ts`).

This began as "Think deeper", a switch in Settings. A Player couldn't weigh it, so it is no setting any more. ADR 0028 added the first look that the app takes itself, what people play, and the limits that hold today. The text before 24 December 2026, with all its numbers, is in git: `git show 166ba7b2:docs/adr/0010-think-deeper-coach-asks-the-engine.md`.

## Who gets it

- **A Why Question**, on every model.
- **A key moment of a Review**, on every model since 25 December 2026.
- **Not a Lesson turn.** The Coach explained a little better with it, but it looked past the reply and then told the Player their own next move: 11 times in 120 answers on Opus, 7 without it. Then the tool was made to stop before the Player's next move. On 120 new turns that gave no better answers (39 missed the point with it and without it), and they came 1.7 seconds later and cost a fifth more. So Lessons do without it.
- **Not the sentence when a game stops at a Blunder.** Free to ask there, Opus did so once in 45.

It is an offer, never an order: "Whether you use it is up to you".

## What it may do

- **It reads chess positions and nothing else.** It opens no file and no connection, and it is the only tool the Coach has (ADR 0001).
- **Every answer is the Engine's judgement** (ADR 0002). A move from an answer may be drawn when it is played on the board the Player sees. The moves of the Coach's own question aren't an answer.
- **Only the desktop builds it** (ADR 0007). Nothing a client sends turns it on or adds a move.
- **Code holds it to its limits**, not the prompt. Once an answer ran to 130,000 tokens over ten minutes, so every answer also has a limit on its length and its time. A question past the limit is refused, and the Coach answers from what it has.
- **What the Coach writes outside its reply is thinking aloud.** The Player never sees it.

## What we measured

On 25 positions, with every claim checked by the Engine at depth 18, the tool made answers more complete and not more accurate. Questions answered in full went from 13 to 18 of 20 on Sonnet and from 17 to 20 of 25 on Opus, for about 7,000 more input tokens, mostly cached.

Two things came out of that:

- **The line's last move gets its own facts.** Without them the Coach described it from the facts of the moves after it, and its false claims doubled.
- **A brief always looks complete to Haiku.** Told to ask only when it falls short, it never asked. So it was told to ask at least once, until the app itself looked first (ADR 0028).

### Which words make the Coach use it well

25 December 2026, Opus 5.6 and Haiku 5.5. Four ways to offer the tool were compared with none on 48 old key moments, and the best two with the old words on 96 new key moments and 60 new questions. A reader that didn't know the version marked the answers.

| Opus, new mistakes | "Only when you can't answer without it" (before) | **"It is up to you"** | "Check what the brief doesn't show" |
| --- | --- | --- | --- |
| Asks, of 96 key moments | 19 | **32** | 50 |
| Misses the point or flagged false, of 156 | 30 | **27** | 33 |
| Really false, read by hand, of 156 | 7 | **8** | 11 |
| Cents for a key moment | 3.1 | **3.3** | 3.6 |

- **Pushing doesn't help.** The third wording was the best on the old mistakes and the worst on the new ones. 27, 30 and 33 may all be chance: the open words went in because the Coach should be free to look, and they cost nothing.
- **At a question the Coach seldom asks**, 4 to 9 times in 60, since the app has looked already.
- **Haiku hardly ever asks**: 6 times in 372 answers under the open words and the pushier ones. So it may now ask at key moments too, and its answers there are as good and as bad as before.
- **The app looking first at key moments too** was tried and brought nothing on Opus: 18 of 96 missed the point, 13 without.
