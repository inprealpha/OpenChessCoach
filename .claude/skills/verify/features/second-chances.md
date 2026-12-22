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
  a mate, a draw, or that it missed a chance. When nothing goes at once, the desktop looks further
  (`packages/shared/src/second-chance-why.ts`): what the reply threatens, what the Engine's line wins a few
  moves on, and which threat the best move stops or makes. A threat the best move allows as well is left out.
  When none of these shows, only the Engine's reply is given. The moves after the try are buttons to step
  through. `Show me` gives the answer.
- **Afterwards** the board is free to explore, the game's own move and the best one are named, and
  the Ask box asks the Coach.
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
