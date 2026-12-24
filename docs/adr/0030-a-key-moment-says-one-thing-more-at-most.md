# A key moment says why, what was better, and at most one thing more

Every part of a key moment was added for a good reason, measured, and true. Together they were too much. One moment could give the app's reason, the Coach's under it, the better move, the reason for that one, a question for the next game, how many others go wrong there, a table of six moves, and what its numbers mean. Three real players' games, played through for a month in the app, showed the same sentence at three of five moments of one Review, and one moment with 44% and 46% for the same position.

So we decided:

1. **A key moment answers two questions:** why did the move fail, and what was better?
2. **After that, at most one line more.** Today there is one kind: how many at the Player's level go wrong there too, once in a Review, at the key moment where most do (ADR 0027). The question to ask before such a move is gone (ADR 0016).
3. **Whatever is added later stands where that line says nothing, never beside it.** It lives in one expression, `more` in `packages/web/src/score/Scoresheet.svelte`.
4. **No reason is given twice.** The Coach's words take the place of the app's (ADR 0021). Where the app says "Nd2 misses Qb3, which wins a bishop", the better move says only how: "Qb3 attacks Black's undefended bishop on b5."
5. **One number for each move:** what the position is worth after it. The number before the move came from the search behind the opponent's last move, so it often differed a little from the best move's.
6. **The other moves are a press away.** **Compare moves** is closed on a desktop too, and stays open once the Player opens it.

What went right (ADR 0027) and the choice between good moves (ADR 0026) stand at moves of their own, never at a key moment.

## What we measured

Ten rapid games of public Lichess players rated 700 to 1930, one Review each, all 43 key moments opened in the running app before and after the change, with the same saved Coach's words (Haiku) and the same Maia-3. Words in the moment's panel, median and most:

| | Before | After |
| --- | --- | --- |
| Desktop, with the Coach | 105, at most 121 | 56, at most 74 |
| Desktop, no Coach | 69, at most 115 | 27, at most 64 |
| Phone, opened, with the Coach | 98, at most 114 | 52, at most 70 |

Before, four of the ten Reviews said more than once how common a mistake is, and two moments had both that and a question to ask; after, none. In 13 of the 39 moments with both numbers, the number before the move wasn't the best move's. We read all 43 moments after the change without a Coach: none gives a reason twice.

## Consequences

- A Player who wants the whole table opens it once in a visit.
- The Coach's words appear where the app's sentence was, also while it is being read. A Player who reads slowly sees it change.
- Whether shorter moments teach more isn't known. In 18 blind choices the owner liked "short, plus the better move" best, and the line about others at their level both times it was offered.

## Amendment: no exercises beside a key moment

Two exercises stood beside a key moment and are gone. We counted where they could appear at the 470 key moments of 108 Lichess games, all graded with the app's own code.

- **Why axb4 first? / What changes if I wait?** set the moves of a line out in two orders. It could appear at 9 of the 470, once as "Why … first?", though the sample game shows it.
- **Compare replies** put the reply in the Review's line beside one from the Coach's own question to the Engine, and asked the Player to tell them apart. It could appear at up to 242, but in 241 of those both replies were Best or Good: two searches had picked differently between sound moves, so there was nothing to tell.

The Player still tries the better move on the board against a reply, plays other replies by hand, and takes the opponent's side with **Switch sides**. What is lost: where a later search found the Review's own reply to be weak, at 1 or 2 of the 470, Auto reply played the stronger one, and now plays the Review's. No real player was asked whether either exercise helped.

## Amendment: Switch sides is gone too

**Switch sides** opened a screen of its own, with the board turned round, to find the opponent's best reply to a key moment. The Review's own board does that: choose **After** (on a phone, tap the move played), play the reply, and it is graded and answered. A second chance and Live Coaching ask for the opponent's best answer as part of trying a move (ADR 0022, ADR 0024). What is lost: the two replies side by side with their winning chances, and Maia's prediction beside one of them.
