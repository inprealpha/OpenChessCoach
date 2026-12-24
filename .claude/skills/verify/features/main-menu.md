# Main menu and navigation

Open `#/` after first run or `#/menu` even on an `empty` run. The **OpenChessCoach** link in the
header returns here. On the phone [Scoresheet](scoresheet.md) use **Review options** → **Main menu**.
Close an open question or description first.

## Sub-features

- In `Main menu`, check that the preview shows the saved position of a game in progress or
  the next Lesson decision, facing the side the Player will play. The five rows
  `Second chances`, `Lessons`, `Puzzles`, `Play a game` and `Your games` come before `Import your
  games` or `Latest game`, and each says what waits there: "Next: …", "3 games to
  go over." While the card shows a second chance, it has the count ("1 of 2 today", none above ten) and the row
  `Second chances` is left out; it is back when nothing is due or the card shows a game.
- Once the day's second chances are done, or five new ones or eight in all were tried today, the card is `Your next game`: "Done for today", the strength the
  start form will have chosen ("About 1200"), the starting position and `Play a game`. It shows only if a position was tried today
  and no game was played since the day of practice began at four in the morning (`packages/web/src/lib/next-game.ts`: the newest game the desktop has,
  or the last Engine Game on this device). `Play a game` is then left out of the rows and `Second chances` says
  "New ones come from the games you play.", or "3 more, if you like." while positions still wait ("Plenty more" above ten). After a game the card is the next Lesson (`second-chances.spec.ts`, "offers a game").
- With no games, the import prompt also has the button `Try a sample Review`: it imports the
  sample game (`packages/shared/src/sample-game.ts`, a Lichess database game, CC0; the same game
  verify mode seeds) with `games.importSample`, as source `sample` with the Player as White, and
  opens its Review, which says "A sample game: it doesn’t count towards your Player Profile."
  Its Review has `counted` 0. The game list names it `(sample)`.
  A second try (another device) finds the same game and opens it: no duplicate. Disabled offline.
  `Try a sample Review` shows until there is a game of the Player's own.
  A sample alone leaves the import prompt in place. Check the whole button at 320 × 568.
- Offline, follow the number of available Reviews to the game list and open a saved copy.
- With games of their own and no linked account the Player gets `Import more` beside `Your games`. Both import
  links open `#/games/import` with the `Username` box focused. `Latest game` names the opponent
  and result and links directly to the newest game's Review.
- With games that [arrived by themselves](imported-game.md#new-games-from-the-linked-account), the
  region `N new games` takes the place of `Latest game`: up to three rows with the opponent, the
  result and side, the opening and, once the desktop has looked through the game, "N moments worth
  another try", then `All your games` when there are more. A game leaves it once it has a Review, or
  after a day.
- The menu opens on the card `Continue`: an Engine Game in progress on this device (kept under
  `engineGame` in its store, no result yet) reads "Your Engine Game: move N, you play
  White|Black." with the link `Continue your game` (to `#/engine-game`). A game not touched for 12
  hours (`playedAt`) comes after a second chance: the card shows the position, and `Play a game`
  says "Your game waits at move N." With no game, a
  [second chance](second-chances.md) that is ready, as `Find a better move`; after the day's positions `Your next game` (above); with none of those either, the card names
  the suggested next Lesson (`Continue` and `Continue the Lesson` for one started, `Your next
  Lesson` and `Start the Lesson` otherwise, see `lesson.md`). **The card never changes under the
  Player's finger:** while the first games come in or are looked through it says `Bringing in your games` or `Looking through your
  games` over an empty board, for 20 seconds at most, as tall as the card it becomes, so the rows below stay put.
  Once it has shown `Your next game`, a Lesson or a game left a while ago it stays that way until the menu is opened again. A position found after that shows on the row `Second chances`. The preview skips a finished game,
  one whose moves cannot be replayed or one without a valid side. Check this also when the
  app closed after the last move but before the result was saved.
- Whether the Player has games: `games.list` with `limit: 1` from the desktop, else the list this
  device kept from the Games screen; while neither is known, neither the prompt nor `Import more`
  shows.
- Offline: the note "Your desktop can’t be reached…", and each choice says `Works without your
  desktop` (Play a game) or `Needs your desktop` (Your games, the import prompt);
  `Import your games` and `Import more` are greyed out (`aria-disabled`, no `href`).
- Each screen names itself in the page title (`Board · OpenChessCoach`, `Review · OpenChessCoach`;
  the menu, and any address that names no screen, is just `OpenChessCoach`), set in `App.svelte`
  (`menu.spec.ts`). A Lesson, a set of Puzzles and a Review say which: `Lesson: Italian Game`,
  `Puzzles: Forks`, `Review: bijean vs ikatsca` (a Review once its game loads, through `titleFrom`
  in `lib/page-title.svelte.ts`).
- The standard header links to `Player Profile` (`#/profile`) and `Settings` (`#/settings`). The Board is
  reached from Your games, under **Paste a PGN**. The current page has `aria-current="page"`. At 560 px and below, `Connection`
  shows a dot and keeps its words for screen readers.
- On a desktop the header, the Scoresheet's too, leads to `Second chances`, `Lessons`, `Puzzles`, `Play`
  and `Games`, and marks the open one (`aria-current="page"`). `Review options` holds Player Profile
  and the connection status on both layouts. On a phone it also holds Flip board, Lessons,
  Settings and Main menu.
- There is no Learn screen: an old link to `#/learn` opens the menu.
- Arrive from a Review, by the header or by `Lessons` in Review options. On a phone open Second chances and go Back, then open
  Lessons and jump to Openings. The heading must clear the header. Scroll the open set picker in
  Puzzles. **‹ Review** stays in reach in each case and restores the position, side and unsent
  Why Question. See `review-return.spec.ts`.
- First run's `Start with this Lesson` opens the Lesson it names (`#/lesson/<id>`).
- While a new Player's games come in, the card says `Bringing in your games` (after 20 seconds, the region `New games` says so) and
  nothing asks for an import (`new-games.spec.ts`).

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

- `empty`: the snapshot shows the region `Import your games` and exactly these links in `Main menu`: the next Lesson, the five
  rows and `Import your games`.
- With `empty`, `Try a sample Review` opens `#/review/<id>?view=score` for bijean vs ikatsca.
  Start the Review and check both key moments in Review options → Game summary.
  `coachctl db get games` then has exactly one row (`source: sample`,
  `player_side: white`), however many times it is tried. Back on
  `#/menu`, the region `Import your games` still offers `Try a sample Review`.
- With `default`, check `Import more` and the `Latest game` link to `#/review/1?view=score` for
  ikatsca. Reopen the menu after making the Review. The link now says `Open Review`.
- After 1. e4 d5 2. exd5 and the Engine's reply in an Engine Game, the menu's region `Continue` shows `Continue your game` and
  "Your Engine Game: move 3, you play White."; after `Resign` it names the next Lesson instead.
- Check Player Profile and Settings from the standard header and the Scoresheet.
- `#/settings` ends with the region `About`: a `Source code` link to
  `https://github.com/inprealpha/OpenChessCoach` and a `Third-party notices` link, shown even when
  the desktop can't be reached. The Maia-3 model's AGPL asks that every Player on the Wi-Fi or
  through the tunnel is offered the source (ADR 0011).
