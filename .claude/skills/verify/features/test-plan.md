# Test a plan

Reach Test a plan from Learn (`#/plan`), or choose **Test a plan from here**
beside the tabs on the Board or in Review notes. On the [Scoresheet](scoresheet.md),
use **Try this position** on desktop or **Retry** before a move on a phone. **Try here**
starts from the position after a move or at the start. The Player supplies both sides of
a line of up to three moves apiece. Only the current visit keeps it.

## Prove it

Drive `e2e/journeys/test-plan.spec.ts` in a fresh verify run.

- From Learn, step through the queen capture. White takes a pawn, the
  knights trade, White takes the queen and Black recaptures. Test the plan.
  Verify that the board stops **before** the second Black reply. No grades,
  Engine lines or Ask box give away the answer.
- Play the bishop from f8 to b4. At verify depth this is Best. Replay
  the only block Qd2, Bxd2+, Kxd2 and Kxd8. White has lost the queen.
  Select the plan’s immediate Kxd8. The queen is still on d1. Try another
  first move, then go back in one step. Home, End, ←, → and F work.
- At Qd2 play Kxd8 then Qxb4. Select each of the two moves and check the
  board stays on that line. At Kxd8 you can test the six moves including
  the lead-up. Only replacing the plan commits the new line.
- Choose **Try the same check in another position**. Now White has played
  Nf3 and Black has played a6 before the exchanges. Test both blocks. Qd2
  again allows Bxd2+. Nd2 leaves the queen at home.
- Check `coach_calls` is empty. Pick Bb4+ in the Engine line and ask why.
  The saved brief names the move, its starting position and Kxd8 as an
  alternative. Switching lines puts the answer away.
- In the Board, test from a variation. Step back and play a different move.
  Escape keeps the old line. Confirming replaces only the rest of the
  plan. Return to the original variation and check its main line too.
- After 1. e4 e5 2. Bc4 Nc6, test Qh5 Nf6 Qxf7#. Try Qe7 as Black.
  Replay Qxf7+ from the plan. It is now a check. Black can take the
  queen. Play Qxf7, then compare with the mate in the original plan.
- In the first game's Review, stop at 11… Rxf7. Test
  axb4 exf3 Qxf3. Look one move further and play Rxf3. The rook takes
  the queen. Go back to the same position. The Review row and number
  of Coach calls stay unchanged.
- Try a lost position, a finished line and a cancelled test. Check a
  move’s grade never overrides the game result. Check that a previously
  missed mate shows up after 15… Nxd7 in the Opera Game. Turn the phone
  sideways and confirm the king and Ask box still fit. With the app cached and
  the desktop offline, the browser's Engine can still test the queen
  example and the Ask box explains why it is unavailable.
