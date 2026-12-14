# Would you still play it?

Open Learn → `Would you still play it?` (`#/same-move`) on a paired device with an empty library.
For the Player’s own moves open a saved Review → **Review options** → **Review notes**.
Choose the same button on the Moments tab.
`e2e/journeys/same-move.spec.ts` drives both routes with the real local Engine at 1280 × 800
and 390 × 844. No account or Coach request is needed for this exercise.

## Try the example

1. Play Black after 10.a4 and after 10.Nbd2. Use the two suggestions or play on the board.
   Change either choice. Until `Compare choices`, expect no score, Move Grade, suggested reply,
   highlighted answer or arrow. Even End only goes as far as the chosen move. On desktop the board
   buttons show both positions. On a phone, pull up the panel to see them together.
2. The Engine prefers Bxf2+ after a4 and h6 after Nbd2 **between those two moves**.
   The first position comes from a [public Lichess game](https://lichess.org/kcMp6XOx#18) from [August 2017](https://database.lichess.org/) (CC0).
   Black played h6 and won. The alternative positions and continuations are variations.
3. `Play the line` starts after Bxf2+ Kxf2. Play Nxe4+, then after Kg1 take the bishop with Nxg5.
   Try the same check on the other board. This time, as White, play Nxe4 with the knight on d2.
   Hint is optional. A different legal move gets its own Engine check and the Player can try again.
   `Show one move` plays an example.
4. Write an optional explanation and compare the two positions after the check. Step through
   either line. Both diagrams advance together. A different move starts a variation. `Back to
   replay` returns to the same step. The note lasts until leaving or starting again.
   From the last position after a4, repeat Ra2 Na7 Ra1 Nc6 twice. The third occurrence is a
   draw. The Engine grades 16…Nc6 as a Blunder for giving up a win, including after stepping
   back, trying Nb5 and replacing it with Nc6.
5. `Try two new boards` gives Qe2 and a3. Try Qe7 as Black after Qe2. It is outside the two
   suggestions but gets a favourable Engine grade at verify depth once both choices are in.
   Answer the check with Qxe4. On the a3 board, play Nxg5 after the king steps away.
6. Try b5. The Engine prefers Nb8 to Bxf2+. Play out the check anyway. Kxf2 accepts the bishop,
   so try declining it with Ke2 or Kf1. After Bg3, play bxc6. Replay the same king move after a4.
   The pawn on b4 cannot make that capture. Switch White’s reply to Kxf2 on both boards.
   Even after Nxe4+ Kg1 Nxg5, the pawn on b5 can still take on c6.

## Find one in a saved Review

These examples use verify mode’s fixed Engine depth. Different search settings can change which
positions qualify, which moves the Engine prefers or whether a comparison is offered at all.

- Use the short SetUp games in the journey. As White in the game with 14…Bb4 15.Qg3 g6, open
  the Qg3 moment, flip the board and type a Why Question without sending it. No comparison
  search starts until the button is pressed. Compare Bxc7 and Qg3 after Bb4 and Bc5.
  In the line Bxc7 Qxc7 Qxd4 the bishop can play Bxd4 from c5. No capture on d4 is legal
  on the other board. An Engine preference is an estimate. The legal difference holds in
  this specific continuation. If no such difference was established, the exercise offers
  two possible replies without attributing the change to a particular capture.
- Search uses the preceding move’s saved Engine lines, then checks the choices on both boards.
  At most nine further desktop analyses run per request, including any checks of the reply.
  Stepping away or stopping suppresses a late answer and cancels further checks.
- As Black after 12.Ne2 c6 13.Nxd6, the leads are too weak. Check for `No clear comparison found`
  and the separate `Try the Learn example` action.
- `Back to Review` restores the open moment, board orientation, position and unsent question.
  `Next move` plays the game move. Compare `games`, `reviews`, `graded_moves` and `coach_calls`
  with the saved rows from before the search. None should change.
