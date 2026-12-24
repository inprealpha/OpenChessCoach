# Second chances

The Player's own Mistakes and Blunders, and positions they held where many go wrong (ADR 0019), to play
again until they find a sound move (ADR 0016).
Reached from the main menu's lead card or its row `Second chances`, `Player Profile` → `Try your
mistakes again`, or `#/second-chances`.

## Sub-features

- **Finding them.** The desktop looks through the 40 newest games when it is idle: no Coach call
  (`coach_calls` stays as it was), one Engine search at a time, taking turns with what the Player asks.
  A game the Engine can't get through is skipped and tried again after ten minutes; when none works, the screen says so. The sample game and games the Player didn't play are left out. The screen shows how far it has got.
  A Mistake or Blunder taken back in an Engine Game (`game_looks.taken_back`) counts too, at the ply it was played,
  unless the move kept there went wrong as well.
- **Held positions** (ADR 0019). One new position in three is one the Player played well where players of their
  rating often don't, by Maia-3 and the Engine. `game_scans.held` counts them (null without Maia-3, so in
  verify mode), and their row in `second_chances` has `held` in its `data`. The question is the same. Afterwards
  the screen says how many go wrong there and shows the usual mistake. Held again, it doesn't return.
- **The order.** Costly mistakes within the Player's reach come first; those punished by a plain capture, check or mate count double, and so do missed chances to win something. A day's new positions come from different games while there are enough of them. Where one game
  gives two in a day's five, its earlier move comes first, because the later position shows it.
- **Other people's positions** (`data/new-positions.json`, `packages/backend/src/new-positions.ts`). They take turns with what came
  back and what is new until eight positions were tried that day, nearest to the Player's rating first, each once. Half have a trap.
  The question has no opponent and no opening; after the answer the screen says how many go wrong there or `No trap here`, and
  `From somebody else’s game on Lichess.` There is no game to open. Their `chance_tries` rows have a `level`, and nothing that
  counts the Player's mistakes reads those. The main menu never shows one (`own` in `chances.next`). A Player with no games
  gets eight on the first evening. Verify mode has them only with `npm run verify` or `newPositions` in a test's options.
- **The question.** The position before the Player's move, facing the Player's side, with the opponent and
  the opening. It doesn't say what was played, how big the mistake was, or what the answer is.
- **How it works is said at first only.** On the first five positions a Player ever tries (`everTried` in
  `chances.next`), the screen says that more than one move may work, that they may have played it well, that a move can be taken
  back, and that the answer comes after a move. After that these lines are gone, and so is the bar at the foot until there is something to press.
- **The best answer** (ADR 0022). After the Player's move, right or wrong, the screen says `Now play Black's best answer.` and the
  opponent's pieces move. `Take it back` returns to the question, and nothing is recorded. The answer brings the
  verdict, which says whether it was the best one, as good, or what the opponent has instead. The `chance_tries` row keeps
  `reply`, `reply_good`, `taken_back`, `move_ms` and `reply_ms`. Not asked where one answer is legal or the game is
  over, and in only one position out of four once 18 of the last 20 answers were good.
- **Any sound move solves it.** A move graded Best or Good does. Another move shows the reply, says why
  it fails and what it cost, and lets the Player try again. The reason comes from the board and the
  Engine's line with no Coach call (`packages/web/src/score/reasons.ts`): what the move lost or stopped guarding,
  a mate, a draw, or that it missed a chance. When nothing goes at once, the desktop looks further
  (`packages/shared/src/second-chance-why.ts`): what the reply threatens, what the Engine's line wins a few
  moves on, and which threat the best move stops or makes. A threat the best move allows as well is left out.
  When none of these shows, only the Engine's reply is given. The moves after the try are buttons to step
  through, up to where the Player would play a move that works in the position (`open` in the answer). `Show me` gives
  the answer, once a move was tried. On a phone the words stand above the rows of moves once the Player has answered,
  with why their own move works first, so the reason is in view without scrolling.
- **Afterwards** the board is free to explore, the game's own move and the best one are named, and
  the Ask box asks the Coach.
- **The Player's idea.** With a Coach on, the answered position asks `What was your idea with Bg5?`, about the move
  that just failed or else the game's own, and the Ask box starts the sentence (`why-question.md`). On a phone the button
  says `Say why`, and the question heads the Ask box. Sending puts that move on the board and asks the Coach about it. It is gone once the Player has asked
  anything, or steps the board elsewhere. A position they held, solved at once, has no such move, so nothing is asked
  (`own-thought.spec.ts`).
- **Playing on.** Solved with a move that leaves the Player a piece or more ahead (and no mate within
  three moves), the position offers `Play on from here` after the reasons. It opens the Engine Game's start form with that position (`engine-game.md`).
- **One game before its Review** (ADR 0017). `#/review/<gameId>` of a game with no Review says how many
  moves are worth another try. `Try them first` starts the Review and opens
  `#/second-chances?game=<gameId>`: that game's untried positions in its own order, five at most, then
  `Open the Review`. The sample game and other people's games get no offer. While a Review is being
  graded the same offer shows under its progress.
- **Opened and left.** A position on the board adds a `chance_opens` row, once a day; the main menu and Learn add none.
  `npm start -- --counts --data-dir <the run's data folder>` prints four weeks of numbers, with those left without a move.
- **Read in the Review.** A second on a Mistake or Blunder of the Player's in a Review adds a `chance_tries` row
  with `first` 0 and no grade: the position waits until tomorrow. So does the one held move a Review names, and a move the Player was told or took back in an Engine Game. A second chance from a reviewed
  game ends with the Coach's text for that move, with no new row in `coach_calls`.
- **What to look for.** From ten mistakes on, `Player Profile` and the end of the day's positions say in
  how many of them the best answer was a check or a capture, when that is at least a third.
- **How common it was** (ADR 0027). Once the position is over, a mistake that about half or more of the players at the
  Player's level make says so after `You played this in the game.`: `About 6 in 10 players at your level go wrong here
  too.` It needs Maia-3, so verify mode shows it only where a journey stands in for the model (`how-common.spec.ts`).
- **Coming back.** Solved at the first try: after 3 days, then 10, then it is fixed. Missed or shown: tomorrow,
  and the count starts again. After the third day it is done, fixed or not: `That was your third go. It won’t come back.` Left after a wrong move, it is there again until it is solved or shown.
  One that came back, a new one and one of other people's take turns, the first that came back first. Five new ones a day,
  and other people's while fewer than eight were tried; then the rest that came back. `Keep going` gives another new one. A wrong move left open comes before both.
  The screen says `This one will be back.` and names no day: with many waiting, it is asked later than it is due.
- **The rate.** `Player Profile` → `Your mistakes` shows Mistakes and Blunders in every 40 moves once five games were
  looked through. Whether that is changing is not said there: [Your rating](rating.md) is.
- **Away from the desktop** (`packages/web/src/lib/kept-chances.svelte.ts`). The device keeps every
  position the Player has started on and a week of new ones, with the Engine's answers (`chances` in
  IndexedDB). It chooses and answers as the desktop would; a move the desktop's Engine didn't list is
  graded by the browser's. Tries wait in `chance-tries` and are sent when the desktop is back, which
  grades them again and puts them in the order they were made. A device that never kept any says so.
- With no games, other people's positions come first; once they are done it links to the import.

## Drive

```bash
npm run verify -- --seed default
C="npm run -s coachctl --"
$C screenshot --route "#/second-chances" --width 390 --height 844
$C db get second_chances
$C days --file games.pgn --names <name>   # a month of sittings without a browser (SKILL.md, section 3)
```

`second-chances.spec.ts` covers the whole path at 1280, 390 and 320 px, with the desktop and without it, and playing on from 1. e4 e5
2. Qh5 Qg5 3. Qxg5 at the same sizes (the seeded positions aren't winning, so they show no button). The clock in verify mode
stands still: `packages/backend/test/second-chances.test.ts` moves it on to check the days.
