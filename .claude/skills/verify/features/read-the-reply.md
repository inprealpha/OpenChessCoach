# Read the reply

Open **Learn → Read the reply** (`#/read-the-reply`) in a paired browser. Run
`npx playwright test read-the-reply.spec.ts` on the built app.

## Try the thought that was wrong

1. On a fresh device after 21…Bxc3, predict **No** about 22.Rxc3. Black has
   played ...Rd1. The question still withholds the mate sign and legal moves.
   Open **Record**. Even the totals should hide the answer while you think.
2. Try b1 then b2, with a tap or Enter, ↑ and Space. Your pawn is still on b2.
   The board has the rook on d1, the king on b1 and a mark on b2. No illegal
   move was played. You can step back before the check.
3. Try **bxc3**, then b1 to b2. This time Kb2 is the only legal reply.
   In a fresh run try b1 to a1 instead. The rook on d1 covers a1 once b1 clears.
   Expand the sentence on a short phone. The whole diagram stays in view.
4. In a fresh visit answer **No**, then **I see mate**. It credits the
   correction after the check and leaves the initial prediction as a miss.
   The other capture’s solution is still hidden. In Record expand **22. Rxc3**.
5. **Just practise** leaves the device store alone. Switch captures, step
   through the moves, go to **Start**, play b2 to c3 and use **Back to study**.
   It restores that exact position. The app menu in the title also returns
   without losing the attempt. **Learn** leaves the activity.

## Return with permission

1. Repeat in a fresh context and choose **Keep a record**. Cancel once.
   No answers in IndexedDB until **Save here**. Then the value for
   `reply-practice` in `ai-chess-coach/kv` contains a revision and a small
   record. For the first example expect a No prediction, b1b2 attempt, a
   marked square and a successful second try. The first answer stays wrong.
   Check the desktop's `coach_calls` table is unchanged.
   Return through the desktop's usual launch link in this tab and in a
   new tab. A valid pairing, the device count and the record stay the same.
   The link uses its code if this browser has no pairing or the desktop
   rejects the old session. Confirm that Settings explains what resetting
   does to practice before you reset. Test a delayed response from an older
   tab and verify the newer record survives.
2. After three days (use Playwright's fixed clock), follow the invitation in
   Learn. Before answering, check **Record → Opened without an answer**.
   It shows when you saw the position without counting it as a result.
   Test a different game before asking for help. **Record → Which hint
   should I offer?** shows what happened. A hint can change when that test
   is difficult. A manual choice takes precedence. Changing sides lets you
   try the attack yourself. The next defence remains assisted.
3. Expand an earlier answer and remove it. Its position stays spent, its facts
   and any link to a new answer disappear. Forget the whole record, confirm
   and read back only a fresh revision. A tab with the old record must fail
   to save it. Pair again and check the whole key is gone.
4. Simulate a broken entry and denied storage separately. Confirm before
   clearing unreadable data. Complete a visit with storage denied and again
   with the network disconnected. No success message for an unwritten record.

## Check a later hint

1. Keep the first visit above with **Decide as we go**. Three days later
   miss the fresh check before help. Try the second capture. Six days after
   the first visit, miss a position on the other topic. Expect a marked
   square. Try the second capture again.
2. On day seven, miss the first idea again. Expect **Change sides**. Before
   accepting, remove the day-three answer in **Record** and go back. Expect
   **Mark the square**. In a separate run, show the right prediction and
   reason on day three. Day seven should offer the square from the start.
3. Run `npx vitest run packages/web/test/reply-month.test.ts`. It checks
   several daily rhythms. A fresh check needs 48 hours from the hint and
   another unseen board. At four boards a day the two topics can both
   come round too soon. Practice stays open even when no check is due.

## Check the positions

`npx vitest run packages/web/test/reply packages/shared/test/chess.test.ts`
replays the game prefixes, both captures and all possible immediate mates.
The 60 positions marked `lichess` come from the
[January 2013 rated games](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst).
The other 12 come from [Mitchell J, Chess Game Dataset (Lichess), version 1](https://www.kaggle.com/datasets/datasnaek/chess).
Both are CC0. An id is the first 16 hex digits of SHA-256 over the UCI moves
separated by single spaces, up to and including the historical capture.
There are no player names or game links. Everything after that capture is
a possibility to test. The source is available from the move above the board.

No Engine evaluation or Coach call is needed. Avoiding mate in one does
not imply a good move. A correct first answer with its reason is evidence
about one question. The two kinds of help are not randomized treatments.
