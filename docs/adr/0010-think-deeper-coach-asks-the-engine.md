# The Coach can ask the Engine while it answers

The brief covers the position, the best moves, the move under discussion and the replies to it (ADR 0009). A Player often wants more: what an alternative leads to two moves later, or why the natural move fails. Without more facts the Coach says nothing about these, or works the chess out itself, which ADR 0002 forbids.

So the Coach gets one tool, `ask_engine`. It names a position by a line of moves from the brief's position, and one move there if it likes. The desktop's Engine answers in the words of a brief: the best moves with their Move Grades, lines, `does` and `result` (`packages/shared/src/coach/engine-tool.ts`).

This began as "Think deeper", a switch in Settings. A Player couldn't weigh it, so it is no setting any more. ADR 0028 added the first look that the app takes itself, what people play, and the limits that hold today. The text before 24 December 2026, with all its numbers, is in git: `git show 166ba7b2:docs/adr/0010-think-deeper-coach-asks-the-engine.md`.

## Who gets it

- **A Why Question**, on every model.
- **A key moment of a Review**, on every model but Haiku. There it made answers fuller and added false claims: 9 without it and 14 with it, over 25 positions. The Coach asks only when the brief doesn't show the main reason.
- **Never a Lesson turn**, which is judged against the Lesson's own notes.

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
