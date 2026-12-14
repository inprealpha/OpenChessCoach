# Main menu and navigation

The main menu is the [Decision Book](decision-book.md). Its index includes the Engine Game in progress or the suggested next Lesson.
The three main choices are `Learn` (`#/learn`, which offers Lessons, Puzzles,
Would you still play it?, Change one clue, Test a plan and Move order), `Play a game` (an Engine Game, `#/engine-game`) and `Review your games` (the game list,
`#/games`). While the Player has no
games, a prompt to import them sits below the choices; once they have games it goes away and
`Import more` sits inside Review your games. The header gives access to Settings, the Player Profile and the Board. On a
phone with the board open, use the Navigation button to reach them.

**Reached from:** the root (`#/`) once first run is done (or `#/menu`, also on an `empty` run whose
first run isn't done); `OpenChessCoach` in the header from any screen.

## Sub-features

- The navigation `Main menu`: the section `Continue` (or `Your next Lesson`) with its one link; the
  list of three choices, each a link with a heading (`Learn`, `Play a game`, `Review your
  games`); with no games, the region `Import your games` (link `Import your games`, to
  `#/games/import`). The header's `Board` icon opens `#/board`. Second look is also available with a connected game library.
- On a phone open Navigation to reach the index. On desktop it sits to the left of
  the playable example. From Latest game use Review this game or Reopen Review.
  A reviewed game also offers Find a decision. With the first game reviewed at 1280×800,
  check that **Find a decision**, **Second look** and **Import more** all fit without scrolling.
  Verify that the index alone never
  requests `games.get` or shows a game set to practise first.
- With no games, the import prompt also has the button `Try a sample Review`: it imports the
  sample game (`packages/shared/src/sample-game.ts`, a Lichess database game, CC0; the same game
  verify mode seeds) with `games.importSample`, as source `sample` with the Player as White, and
  opens its Review, which says "A sample game: it doesn’t count towards your Player Profile."
  Its Review adds no Move Grade counts and no Coach note. The game list names it `(sample)`.
  A second try (another device) finds the same game and opens it: no duplicate. Disabled offline.
  The sample is not the Player's game: with only the sample in the list, the import prompt stays,
  without `Try a sample Review`, and there is no `Import more`.
- With games of their own: no import prompt; `Import more` inside Review your games, to
  `#/games/import`, which opens the game list with the `Username` box focused.
- Check the section `Continue`: an Engine Game in progress on this device (kept under
  `engineGame` in its store, no result yet) reads "Your Engine Game: move N, you play
  White|Black." with the link `Continue your game` (to `#/engine-game`); with none, the section names
  the suggested next Lesson (`Continue` and `Continue the Lesson` for one started, `Your next
  Lesson` and `Start the Lesson` otherwise; see `lesson.md`). The choices follow: `Learn`, `Play a
  game`, `Review your games`. The game goes from the section once it is over. The saved moves are replayed first: a game whose
  moves can't all be played, whose side isn't White or Black, or that is already over on the board
  (the app closed before its result was saved) is not offered.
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
- The header (banner), on every screen once paired: links `Player Profile` (`#/profile`) and
  `Settings` (`#/settings`), icons with `aria-current="page"` on their own screen. Below 400px wide
  the `Connection` status shows its dot only; its words stay for screen readers.
- The Learn screen: the navigation `Learn` with `Lessons`, `Puzzles`, `Change one clue`, [Test a plan](test-plan.md) and [Move order](move-order.md), then "Your next Lesson:
  <name>", a link to the same Lesson as the catalogue's `Your next Lesson` (`lesson.md`).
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

`menu.spec.ts` drives every sub-feature; `offline.spec.ts` checks the offline labels.

## Proof

- `empty`: the snapshot shows the region `Import your games` and, on desktop, nine links in `Main menu` including the four examples.
- `empty`: `Try a sample Review` opens `#/review/<id>` for bijean vs ikatsca, whose Review has
  four key moments; `coachctl db get games` then has exactly one row (`source: sample`,
  `player_side: white`), however many times it is tried, and `grade_counts` stays empty. Back on
  `#/menu`, the region `Import your games` still shows, without `Try a sample Review`.
- `default`: no `Import your games` region; `Import more` inside Review your games.
- After 1. e4 d5 2. exd5 and the Engine's reply in an Engine Game (Beginner), the menu's region `Continue` shows `Continue your game` and
  "Your Engine Game: move 3, you play White."; after `Resign` it names the next Lesson instead.
- From any screen, the banner's `Board`, `Player Profile` and `Settings` open those screens.
- `#/settings` ends with the region `About`: a `Source code` link to
  `https://github.com/inprealpha/OpenChessCoach` and a `Third-party notices` link, shown even when
  the desktop can't be reached. The Maia-3 model's AGPL asks that every Player on the Wi-Fi or
  through the tunnel is offered the source (ADR 0011).
