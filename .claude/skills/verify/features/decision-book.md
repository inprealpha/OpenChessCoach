# Decision Book

The Player finds a reply that spoils a plan, demonstrates the danger, then changes sides and tries another plan. This is exploratory play. It does not add a Review, a Move Grade or a Player Profile entry.

## Reaching it

After first run, load `#/` or `#/book`. The example pages are `#/book/castle`, `#/book/guard`, `#/book/bishop` and `#/book/knight`. On desktop the index sits beside the board. On a phone use Navigation for the index or the arrows to switch examples. Select the description to expand it with the board still visible.

## Proof

1. On the first board the table shows the historical 9… d6 and White's intended castle. Keep the answer hidden. As Black, play d7 to d5. The board plays 10. O-O. Take c4 with the d5-pawn. Choose Play White. The board returns to just after 9… d5. Try 10. Bb3, an alternative to the suggested 10. Bd3. Compare should alternate between the two plans. Select a move in the table to see its exact position. Explore it on the Board and use the browser’s Back button to recover the comparison.
2. At 393×659 and 375×600 check that “Keep O-O legal. I’ll play it.” appears beside Play Black before opening the description. At 375×548 the heading says “Keep castling legal.” A move like 9… Bxc3+ prevents the plan. The table must leave White’s next move empty in the attempted line.
   Try again, play 9… b5 then 10… bxc4 and compare with 10. Bxb5. White takes the pawn instead of castling, and Black has no recapture. Open the description to find the knight on f6 as a clue. The answer remains hidden. **Your line** shows the bishop taken after castling. **See Bxb5** returns to the counter. The arrow follows the active row. **Change b5** returns to the initial position.
3. From The a-pawn, play 7. Be3, then after 7… a6 play 8. Bxc5. Choose Play Black, 7… d6, If Bxc5 and Play dxc5. The fourth move appears on the board and in the table. On A rook check, the original game contains part of the answer. It should remain hidden until the Player has demonstrated the reply.
4. In the default seed, finish a Review of the first game. Choose Find a decision from the index or the Review. Cancel the search and retry. Use Show a move through the exercise and return to the game. Confirm the Review and game rows are unchanged. A game without a Review offers to open it. A bounded search with no clear example leaves the game available. Disconnect the desktop and play an example.
5. Repeat with keyboard, touch and a short browser window. Neither the four examples nor the saved-game search should make a Coach call. The prepared examples reuse the installed Engine’s readings when the version matches. A saved game uses the browser Engine on demand.

Run `decision-book.spec.ts`, `menu.spec.ts` and `imported-game.spec.ts`. Use `node scripts/prepare-counterplay.ts --check` for a full rebuild and comparison of prepared readings.
