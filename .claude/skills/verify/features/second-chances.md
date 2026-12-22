# Second chances

The Player's own Mistakes and Blunders, to play again until they find a sound move (ADR 0016).
Reached from the main menu's lead card, `Learn` → `Second chances`, `Player Profile` → `Try your
mistakes again`, or `#/second-chances`.

## Sub-features

- **Finding them.** The desktop looks through the 40 newest games when it is idle: no Coach call
  (`coach_calls` stays as it was), one Engine search at a time, taking turns with what the Player asks.
  A game the Engine can't get through is skipped and tried again after ten minutes; when none works, the screen says so. The sample game and games the Player didn't play are left out. The screen shows how far it has got.
- **The question.** The position before the mistake, facing the Player's side, with the opponent and
  the opening. It doesn't say what was played, how big the mistake was, or what the answer is.
- **Any sound move solves it.** A move graded Best or Good does. Another move shows the reply, says why
  it fails and what it cost, and lets the Player try again. The reason comes from the board and the
  Engine's line with no Coach call (`packages/web/src/score/reasons.ts`): what the move lost or stopped guarding,
  a mate, a draw, or that it missed a chance. When none of these shows, only the Engine's line is given. `Show me` gives the answer.
- **Afterwards** the board is free to explore, the game's own move and the best one are named, and
  the Ask box asks the Coach.
- **One game before its Review** (ADR 0017). `#/review/<gameId>` of a game with no Review says how many
  moves are worth another try. `Try them first` starts the Review and opens
  `#/second-chances?game=<gameId>`: that game's untried positions in its own order, five at most, then
  `Open the Review`. The sample game and other people's games get no offer. While a Review is being
  graded the same offer shows under its progress.
- **Read in the Review.** A second on a Mistake or Blunder of the Player's in a Review adds a `chance_tries` row
  with `first` 0 and no grade: the position waits until tomorrow. A second chance from a reviewed
  game ends with the Coach's text for that move, with no new row in `coach_calls`.
- **What to look for.** From ten mistakes on, `Player Profile` and the end of the day's positions say in
  how many of them the best answer was a check or a capture, when that is at least a third.
- **Coming back.** Solved at the first try: after 3 days, then 10, then it is fixed. Missed or shown: tomorrow,
  and the count starts again. Left after a wrong move, it is there again until it is solved or shown.
  Five new positions a day; `Keep going` gives another.
- **The rate.** `Player Profile` → `Your mistakes` shows Mistakes and Blunders in every 40 moves once five games were
  looked through. It says `Fewer` or `More than before` only when 20 games against the 20 before
  differ by more than chance explains.
- Offline the screen says it needs the desktop. With no games it links to the import.

## Drive

```bash
npm run verify -- --seed default
C="npm run -s coachctl --"
$C screenshot --route "#/second-chances" --width 390 --height 844
$C db get second_chances
```

`second-chances.spec.ts` covers the whole path at 1280, 390 and 320 px. The clock in verify mode
stands still: `packages/backend/test/second-chances.test.ts` moves it on to check the days.
