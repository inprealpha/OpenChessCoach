# Test my reasoning

Open the seeded Italian Game in **Review** or open **Learn → Test my reasoning**
(`#/test-my-reasoning`) on a paired browser. Run
`npx playwright test e2e/journeys/test-my-reasoning.spec.ts` on the built app.

## Four claims from one position

1. Start the Review once. Reopen it and choose **11. Bxf7+ → Test my reasoning**.
   The chooser should name four ideas without showing which black piece moved.
   Play f8 to f7 immediately or choose **Something else → Play both sides**.
   Try a continuation and use **Back to questions**. Nothing was recorded.
2. Choose **Only the king could take.** Check the position after the bishop lands
   on f7, with Black to play. Select f8. No dots or spoken legal destinations
   yet. Try f7. The rook takes the bishop, showing another piece can capture.
   Return to **Start**. Both f8 and f7 should be marked. Try a move in the
   position, use **Back to answer** and check the same board comes back.
3. Try g8 to h8 under that first claim. Kh8 is legal but leaves the bishop
   alone. On a phone, tap **Kh8 Yours**, **Rxf7 Game** and **Bxf7+ Start**
   to compare your move with the game and restore the original position.
   Use **Change question → The king had to take.** Kh8 now works, since
   it answers the check without taking the bishop. Under **The king had to
   move.** Kh8 moves the king and Rxf7 keeps it on g8.
4. Choose **I could take back at once.** Check that Rxf7 has been played and
   it is White's turn. **No such move** correctly rules out a recapture.
   In the same game's **Moves → 5. d4** only the recapture question applies.
   After ...exd4, Qxd4, cxd4 and Nxd4 all count.
5. Check **Review** and the browser Back gesture separately. Look for the
   same moment or selected move, same position, same unsent Why Question.
   Read back `reviews` and `coach_calls` before and after. Both stay unchanged.

Run the journey **a friend’s saved Review**. After changing or unlinking the
account, reopen 11. Bxf7+ in that same Review. The Ask box remains available.
Neither **Test my reasoning** nor **Ask about this move** should appear. Both
appear for the Player’s own Imported Game. On the sample, only **Test my
reasoning** appears.

For a shorter example, import **1. e4 e5 2. Bc4 Nc6 3. Bxf7+ Kxf7
4. Nf3 Nf6 5. O-O d6 6. d4 Bg4 0-1** as White. At 3.Bxf7+, ask about
the king capture. Both Ke7 and Kxf7 answer the check, but Kxf7 took the
bishop in the game. Replay both, then go back and try the Player's idea.

## A Coach offer is optional

Run the journey named **offer a guarded question only for typed words**.
It uses the verify fixture's `app.script` to supply a fake Coach reply with
`practiceQuestion: "other"` and the normal answer text.
At 11. Bxf7+, type “I thought only the king could take.” into the Ask box.
One Why Question makes one Coach call. **Skip** restores the direct choice.
Ask again with the same scripted reply. Open the suggestion, use **Change
question** and choose a different claim. No other call is made by practice.

Repeat with a ready-made question, missing or unknown key, the wrong key for
5. d4, and a Coach failure. Each leaves the direct choice available. In
`practice-question.test.ts`, verify the offer cannot bypass the Coach guard,
change the answer's moves or come from an unrelated position or game.

## Remember one question here

1. From the first question, use **Another board**. After 7. Bxf7+ the piece
   on e5 decides whether it can capture the bishop. Demonstrate Nxf7 with
   the knight and rule out the capture with the pawn. The order can vary.
   **For another day → Cancel** should leave no `reasoning-practice` entry
   in IndexedDB's `ai-chess-coach/kv`.
2. Use **For another day → Save here**. Read just that key. Expect a revision
   and `data` containing one question key, the local calendar day it was saved
   and practice visits. A visit has an anonymous board id, day and optional
   first answer (UCI move, `none` or `help`). No game id, conversation, free
   text, assessment, username or inferred weakness. Open **Record** to see
   the two outcomes separately. Look for **Knight on e5** and **Pawn on e5**
   beside the repeated move label. Use **Show me** on another board to check
   the separate help entry.
3. At the white knight on e4 after ...Bxf2+, try e4 to f2 in each of the
   next pair. In one, moving exposes the king on e1 to the queen on e7.
   Check the highlighted squares. The knight must stay on e4, and Nxf2 must
   be absent from the replay buttons. In the other, the capture is legal.
4. Advance the browser's local date by a day. **Learn** explains the offer
   because the Player chose to save the question. **Try a fresh board** uses
   one of two held-back positions. Reload before answering. **Record** now
   shows an opened board without an answer. The other held-back position
   becomes available the following day. No position repeats in that record.
   Open the interrupted row and play it through. An answer or request for help
   on this replay must leave the original row and revision untouched. Reopen
   an answered row too. Verify that the first answer still stands.
5. Check replacement and forgetting separately. Cancel each once, then
   confirm. Forgetting leaves only a new revision. Another tab with an older
   copy cannot restore it. Check disabled storage still allows practice and
   a broken record requires confirmation to remove. The normal desktop launch link reuses
   a valid pairing and keeps this record. Reset pairing and verify that
   both this record and Read the reply's separate record are cleared.

## Devices and positions

Check the 1280 × 800 desktop and 390 × 844 phone. Also use 393 × 659 and
320 × 568 in WebKit. Try a long typed question, long answer and an offer.
The Ask box stays reachable. Tap, use the keyboard and flip with **F**.
Scroll the explanation and check the whole board remains visible. Disconnect
after opening Learn and letting the app cache its assets. Finish the activity
and read the local record offline. Open a new tab while the desktop is still
unreachable. Check that the saved question and all pieces load there too.

`npx vitest run packages/web/test/reasoning packages/backend/test/practice-`
checks every position, legal reply, side to move and first answer. The 24
practice positions and following two plies are from Lichess contributors'
January 2013 rated standard games (CC0). Each id is the first 16 hex digits
of SHA-256 over the space-separated UCI moves leading to that position.
The tests check the combined hash of all 24 paths and continuations.
