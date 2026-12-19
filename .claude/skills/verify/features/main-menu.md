# Main menu and navigation

Open `#/` after first run or `#/menu` even on an `empty` run. The **OpenChessCoach** link in the
header returns here. On the phone [Scoresheet](scoresheet.md) use **Review options** → **Main menu**.
Close an open question or description first.

## Sub-features

- In `Main menu`, check that the preview shows the saved position of a game in progress or
  the next Lesson decision, facing the side the Player will play. The three links `Learn`,
  `Play a game` and `Review your games` come before `Import your games` or `Latest game`.
- With no games, the import prompt also has the button `Try a sample Review`: it imports the
  sample game (`packages/shared/src/sample-game.ts`, a Lichess database game, CC0; the same game
  verify mode seeds) with `games.importSample`, as source `sample` with the Player as White, and
  opens its Review, which says "A sample game: it doesn’t count towards your Player Profile."
  Its Review adds no Move Grade counts and no Coach note. The game list names it `(sample)`.
  A second try (another device) finds the same game and opens it: no duplicate. Disabled offline.
  Keep `Try a sample Review` visible whether the library is empty, sample-only or populated.
  A sample alone leaves the import prompt in place. Check the whole button at 320 × 568.
- A due question shows `1 saved question ready`. Leaving it unanswered shows
  `Resume 1 saved question` on return. The menu gives away neither the question nor the answer.
- Offline, follow the number of available Reviews to the game list and open a saved copy.
- With games of their own the Player gets `Import more` beside `Review your games`. Both import
  links open `#/games/import` with the `Username` box focused. `Latest game` names the opponent
  and result and links directly to the newest game's Review.
- The menu opens on the card `Continue`: an Engine Game in progress on this device (kept under
  `engineGame` in its store, no result yet) reads "Your Engine Game: move N, you play
  White|Black." with the link `Continue your game` (to `#/engine-game`); with none, the card names
  the suggested next Lesson (`Continue` and `Continue the Lesson` for one started, `Your next
  Lesson` and `Start the Lesson` otherwise, see `lesson.md`). The preview skips a finished game,
  one whose moves cannot be replayed or one without a valid side. Check this also when the
  app closed after the last move but before the result was saved.
- Whether the Player has games: `games.list` with `limit: 1` from the desktop, else the list this
  device kept from the Games screen; while neither is known, neither the prompt nor `Import more`
  shows.
- Offline: the note "Your desktop can’t be reached…", and each choice says `Works without your
  desktop` (Play a game, Learn) or `Needs your desktop` (Review your games, the import prompt);
  `Import your games` and `Import more` are greyed out (`aria-disabled`, no `href`).
- Each screen names itself in the page title (`Board · OpenChessCoach`, `Review · OpenChessCoach`;
  the menu, and any address that names no screen, is just `OpenChessCoach`), set in `App.svelte`
  (`menu.spec.ts`). A Lesson, a set of Puzzles and a Review say which: `Lesson: Italian Game`,
  `Puzzles: Forks`, `Review: bijean vs ikatsca` (a Review once its game loads, through `titleFrom`
  in `lib/page-title.svelte.ts`).
- The standard header links to `Board` (`#/board`), `Player Profile` (`#/profile`) and `Settings`
  (`#/settings`). The current page has `aria-current="page"`. At 560 px and below, `Connection`
  shows a dot and keeps its words for screen readers.
- On the Scoresheet, `Games` opens `#/games`. On desktop, `Practice` opens Learn, with Board and
  Settings beside it. `Review options` holds Player Profile and the connection status on both
  layouts. On a phone it also holds Flip board, Board, Settings and Main menu.
- `Learn` (`#/learn`) offers Lessons, Puzzles, [Would you still play it?](same-move.md),
  Change one clue, [Test a plan](test-plan.md), [Move order](move-order.md),
  [Opening switch](opening-switch.md), [Read the reply](read-the-reply.md) and
  [Test my reasoning](test-my-reasoning.md). Without a practice offer the next Lesson
  link matches the catalogue's `Your next Lesson` (`lesson.md`).
- Arrive from **Practice** in a Review. Check the game name and the suggested
  practice position. Try **Skip** and verify all activities are available.
  On a phone scroll to Move order and go Back, then open Lessons and jump to
  Openings. The heading must clear the header. Scroll the open set picker in
  Puzzles. **‹ Review** stays in reach in each case and restores the position,
  side and unsent Why Question. See `review-return.spec.ts`.
- Change one clue (`#/change-one-clue`, `change-one-clue.spec.ts`): pick Works or Fails on both
  boards. No highlights, hints or Coach calls before Compare answers. Reject both: danger spotted
  but safe move missed. Replay the queen capture: mate with the bishop on c4, king takes the queen
  with it on b5. Try another move, return, ask why, then switch boards: no stale answer. Two days
  after the first completed pair, Learn offers the other side if not yet practised on this device.
- First run's `Start with the Lessons` opens the Lessons (`#/lessons`).

## Drive

```bash
npm run verify -- --seed empty            # no games: open #/menu
npm run verify -- --seed default          # one Imported Game: open #/
C="npm run -s coachctl --"
$C snapshot --route "#/menu"              # the accessibility tree of the menu
$C screenshot --route "#/" --width 390 --height 844 --full-page   # phone size
```

`menu.spec.ts` checks the menu and sample. `offline.spec.ts` checks the offline labels.

## Proof

- `empty`: the snapshot shows the region `Import your games` and exactly five links in `Main menu`.
- With `empty`, `Try a sample Review` opens `#/review/<id>?view=score` for bijean vs ikatsca.
  Start the Review and check all four key moments in Review notes.
  `coachctl db get games` then has exactly one row (`source: sample`,
  `player_side: white`), however many times it is tried, and `grade_counts` stays empty. Back on
  `#/menu`, the region `Import your games` still offers `Try a sample Review`.
- With `default`, check `Import more` and the `Latest game` link to `#/review/1?view=score` for
  ikatsca. Reopen the menu after making the Review. The link now says `Open Review`.
- After 1. e4 d5 2. exd5 and the Engine's reply in an Engine Game (Beginner), the menu's region `Continue` shows `Continue your game` and
  "Your Engine Game: move 3, you play White."; after `Resign` it names the next Lesson instead.
- Check Board, Player Profile and Settings from the standard header and the Scoresheet.
- `#/settings` ends with the region `About`: a `Source code` link to
  `https://github.com/inprealpha/OpenChessCoach` and a `Third-party notices` link, shown even when
  the desktop can't be reached. The Maia-3 model's AGPL asks that every Player on the Wi-Fi or
  through the tunnel is offered the source (ADR 0011).
