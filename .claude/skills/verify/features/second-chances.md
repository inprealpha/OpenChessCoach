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
- **Playing on.** Solved with a move that leaves the Player a piece or more ahead (and no mate within
  three moves), the position offers `Play on from here`: beside `Next position` on a desktop, after the
  reasons on a phone. It opens the Engine Game's start form with that position (`engine-game.md`).
- **Coming back.** Solved at the first try: after 3 days, then 10, then it is fixed. Missed or shown: tomorrow,
  and the count starts again. Left after a wrong move, it is there again until it is solved or shown.
  Five new positions a day; `Keep going` gives another.
- **The rate.** `Player Profile` → `Your mistakes` shows Mistakes and Blunders in every 40 moves once five games were
  looked through. It says `Fewer` or `More than before` only when 20 games against the 20 before
  differ by more than chance explains.
- **Away from the desktop** (`packages/web/src/lib/kept-chances.svelte.ts`). The device keeps every
  position the Player has started on and a week of new ones, with the Engine's answers (`chances` in
  IndexedDB). It chooses and answers as the desktop would; a move the desktop's Engine didn't list is
  graded by the browser's. Tries wait in `chance-tries` and are sent when the desktop is back, which
  grades them again and puts them in the order they were made. A device that never kept any says so.
- With no games it links to the import.

## Drive

```bash
npm run verify -- --seed default
C="npm run -s coachctl --"
$C screenshot --route "#/second-chances" --width 390 --height 844
$C db get second_chances
```

`second-chances.spec.ts` covers the whole path at 1280, 390 and 320 px, with the desktop and without it, and playing on from 1. e4 e5
2. Qh5 Qg5 3. Qxg5 at the same sizes (the seeded positions aren't winning, so they show no button). The clock in verify mode
stands still: `packages/backend/test/second-chances.test.ts` moves it on to check the days.
