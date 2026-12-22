# Second chances

The Player's own Mistakes and Blunders, to play again until they find a sound move (ADR 0016).
Reached from the main menu's lead card, `Learn` → `Second chances`, `Player Profile` → `Try your
mistakes again`, or `#/second-chances`.

## Sub-features

- **Finding them.** The desktop looks through the 40 newest games when it is idle: no Coach call
  (`coach_calls` stays as it was), one Engine search at a time, and it waits while a Player uses the
  Engine. The sample game and games the Player didn't play are left out. The screen shows how far it has got.
- **The question.** The position before the mistake, facing the Player's side, with the opponent and
  the opening. It doesn't say what was played, how big the mistake was, or what the answer is.
- **Any sound move solves it.** A move graded Best or Good does. Another move shows the reply that
  punishes it and lets the Player try again. `Show me` gives the answer.
- **Afterwards** the board is free to explore, the game's own move and the best one are named, and
  the Ask box asks the Coach.
- **Coming back.** Solved at the first try: after 1, 3 and 10 days, then it is fixed. Missed or shown: tomorrow.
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
