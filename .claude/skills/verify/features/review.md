# Review

The desktop grades the game and saves all Move Grades before requesting optional explanations.
A saved Review reopens without a Coach call. The public sample can reuse the bundled Stockfish
lines at production depth. At either depth, its walkthrough opens at 11. Bxf7+.

From **Your games** choose **Review** or **Open Review**. The game list, **Latest game**,
**Try a sample Review** and **Review this game** after an Engine Game lead to `#/review/<gameId>`,
with or without `?view=score`: there is one Review screen, the [Scoresheet](scoresheet.md), before,
during and after the Review is made. Choose **Start the Review** for a game without one. Once made,
it opens before the key moment that lost the most, or on its summary at the start of the game if none
qualify. A game the Player lost on time while winning opens on its summary too, which starts with "You were winning when your
time ran out." (on a phone the line under the board says it). It takes a `Termination` of "Time forfeit" (Lichess) or
"… won on time" (chess.com), and about three pawns or more for the Player both before and after the last move
(`imported-game.spec.ts`, "a game lost on time while winning"). **Next moment** goes on to those not opened yet, then back to any before it.

**Review options** → **Game summary** (on a phone **Summary and all moves**) opens the region
`Game summary`: the overview, the key moments and **Switch sides**, on a phone every move too. It
also shows at the game's first position. `Back to 11. Bxf7+`, **Done** (phone), Escape and browser Back
return to the move that was open. The question in the Ask box stays (`review-draft.spec.ts`).

## Making it and reading it

- A key moment says the one thing the Player missed, then the better move and how it deals with that,
  in two or three short sentences. It asks the Coach once and gives no general advice
  (`game-record.test.ts`).

- At 360 × 640, check that the whole `Start the Review` button is visible without scrolling.
  With the Coach off, finish a Review, reopen it and check every grade. With a scripted limit, the
  phone says `Grades saved · Coach options`; after the limit clears, the open part is asked for by
  itself. Parts already written stay saved. Check the original
  `graded_moves` rows again (`local-review.test.ts`, `review-words.spec.ts`).
- `Start the Review` shows grading progress as the desktop reports each position analysed, in the
  card that held the button. The button is gone from the first click, and a second `review.start`
  for a game whose Review is being made waits for that one, so a double click makes one Review
  with no error. The Review opens once it is graded, with no Coach call made yet (ADR 0021).
- The Coach's words come one part at a time (`review.explain`): the open key moment and the next
  one ahead, and after the last one, or when the summary is open, the overview. Meanwhile the
  moment shows its checked reason and the line "The Coach is writing about this move…". Words that
  arrive then take the place of the app's reasons, for the move and for the better one. A part that fails says
  so with `Ask again`, and isn't asked for again by itself. Check `coach_calls`: one row per part
  opened or read ahead, none for a move stepped over (`review-words.spec.ts`,
  `packages/web/test/coach-parts.test.ts`). After **Try them first** the Coach writes every part
  meanwhile (`second-chances.spec.ts`). `coachctl review <gameId>` reads every part.
- **Which would you least like to face?** Once a game at most, the summary has "A choice between good
  moves" under the key moments (ADR 0026). It opens one of the Player's own sound moves with the
  board before it and two to four sound moves to pick from. Before the pick nothing says which is
  hardest, and the page leaves out the board's arrows, the best move, the grades and the comparison; after it, every move shows how many go wrong, then the usual mistake, why it fails, and
  `Show it on the board`. The desktop works it out after the Review has opened, in 10 to 20 seconds
  (`testing_moves`: one row, `data` null when the game has none). Verify mode has no Maia-3, so a
  disposable copy never shows it: `testing-move.spec.ts` stands in for the model.
- `Switch sides` is in Review options and in the summary. It opens at the key moment being read, or
  the first. Only moments with at least two graded replies qualify. In game 1, play
  Black after 11. Bxf7+ with no arrows, game continuation or Coach text. Try Kxf7: compare 55%
  with Rxf7's 62% for Black. Play on after either as White, ask why, and go back without changing
  the game: the first Back is the replies, the second the Review. `e2e/journeys/switch-sides.spec.ts`
  covers desktop and phone. Verify mode has no
  local Maia prediction. The comparison says “Engine’s second choice” or identifies Maia when
  the local model supplies the alternative.
- A Review being made goes on while the Player is on another screen: coming back (inside the
  app, no reload) shows its progress again, not `Start the Review`, and it finishes there with no
  second `review.start` (the device keeps the request in `packages/web/src/lib/review-runs.svelte.ts`).
- A Review being made outlives the page too: a reload or a closed tab leaves the desktop to finish
  and save it, because a Review stops only when the desktop app closes, never with the connection
  that asked for it. Reopened while it is being made (`review.get` says `beingMade`), the screen
  asks again, which joins it: "Grading move N of 48…" from where it has got to, then the key
  moments, with no `Start the Review`.
- The last opening note in a game's first ten half-moves ends with what strong players often do next with
  the Player's side, in 27 openings: at `2. Nc3` in the Closed Sicilian, "As White, strong players often push
  the f-pawn to f4 soon." An earlier note never has it. On a phone the note shows two lines, and a tap the rest.
- With the desktop away, the note "Reviews live on your desktop, which can’t be reached right
  now. This one opens here once it is back." with the game's line from the list this device kept,
  instead of "Loading the game…"; the Review opens by itself when the desktop is back.
- A game that can't be loaded, such as one deleted from the game list, says why ("That game is not
  in your game list.") and offers `Back to the menu`.
- A connection that drops and comes back leaves the screen as it was: the open key moment and the
  position on the board stay (the screen loads once per game, never on a reconnect). A Review
  being made says "The connection to your desktop dropped. The Review goes on once it is back.",
  asks the desktop again once it is back (which returns the finished Review, joins the one still
  being made from where it has got to, or starts over if the desktop was restarted) and finishes
  with no click; after five drops it stops and says so, with `Start the Review`. (`offline.spec.ts`,
  "a connection that drops and comes back …", "a Review being made rides out a dropped
  connection …" and "… rides out a blip with the desktop still up …".)
- A game with no key moments says why, in words that fit a win ("A clean game: …"), a short game
  the Player didn't win, under 10 of their moves, such as one resigned in the opening ("A short
  game, with no key moment to walk through: …"), or a longer loss or draw ("You made no mistake
  or blunder while the game was still open, …").
- The step buttons step from the position on the board: from an open key moment (the position
  before its move) `Next move` plays that move and `Previous move` goes one move back.
- On a desktop and on a phone the page is one screen tall and never scrolls. Before the Review the
  board, the moves and the controls are where they will be after it, without grades, and the whole
  `Start the Review` button is in the first screen down to 320 × 568.
- In a key moment on the Player's own side, opening “Questions to ask about this move” makes no call.
  Choosing an attack, missed reply or rushed move sends one Why Question. In `coach_calls`, check
  its `question` and `move` against the choice and the open moment. Other moves, the sample and games
  that aren't the Player's don't have it (`imported-game.spec.ts`).
- The move list numbers moves from the game's start position, so a game set up from a position
  (`[SetUp "1"]`, `[FEN …]`) reads `40… Kd3`, `41. Ra3+`, as the key moments do.
- The overview, at the top of the summary: how the Player played, where it went
  wrong, how the opponent played and the moves that stood out on both sides. Its brief (job
  `review-overview`, on the Review moments' model) holds each side's Move Grade counts, the key
  moments with the Engine's best move instead, and up to eight standout moves
  (`pickStandouts` in `packages/shared/src/key-moments.ts`): both sides' Mistakes and Blunders, and
  Best moves where every other move the Engine listed was a Mistake's worth worse (`only: true`),
  never a recapture or a move once the game was decided. There is no Move Grade above Best. The
  guard lets it name only those moves and the key moments' better moves, and draw nothing. Each
  game move it names is a button `Go to move <N. SAN>, <Move Grade>`, inline in its text, that
  puts the board on the position after that move, or before it for a key moment, and closes the summary; a named move its text
  doesn't write with its number is listed after the text. A game with no moves
  gets no overview and no Coach call. Saved with the Review
  (`reviews.overview`, JSON), it reopens with no Coach call; a Review saved before there were
  overviews, or made while Settings could turn them off, has none (`overview: null`).
- In the summary each key moment is one row: a button with the move, a Move Grade badge and the
  Player's Winning Chances before and after their move ("49% → 42%", a forced mate as a mate
  phrase), which opens the moment on the board. The open moment shows the move played with its own number, the
  explanation and the best move with its number, as a button ("Try axb4, best move"), which plays it as a variation
  from the position before the moment; the other choices are rows of `Compare moves`, which opens with a press. Winning
  Chances come from the Review's own graded moves: no new data and no Engine run.
- Review arrows on the position before a move, drawn from the Review's graded moves with no
  Engine run: the img `Move played: <SAN>, <Move Grade>` in ink (`data-kind="played"`, drawn
  last) and the img `Engine’s best: <SAN>` in orange (`best`), or one `Move played: <SAN>, <Move
  Grade>, the Engine’s best` when they are the same move. Each arrow colour has one meaning
  (see the [arrow table](../../../../docs/design/interface-guidelines.md#arrows-and-marks)).
  The list `Arrow colours` names the ones it shows. An answer with arrows replaces the Review and
  threat arrows with the Coach's arrows, until the board moves on.
  Their names follow `Arrow <from> to <to> (<kind>)`. An arrow for the move played stays navy.
- One number per position: the move list, the comparison, the summary and the Coach's brief all read
  `scoreAfterPly` (`packages/shared/src/position-score.ts`), the score that graded the move reaching
  the position (the Engine's best line at the start), so they always agree with each other and with
  the Move Grades.
- The move list with every Move Grade, kept scrolled to the current move; a Why Question on any move.
- The step buttons and Lichess's keys for them (← → one move, Home or ↑ the start, End or ↓ the
  end; see `board-and-engine.md`), with or without a Review (`imported-game.spec.ts`, "before its
  Review, the arrow keys step …").
- Move Grade symbols on the board: stepping to a graded move (either side's) draws its symbol in
  the corner of the square it landed on, an image named like `Mistake on f7`: `?!` Inaccuracy, `?`
  Mistake, `??` Blunder, a star for Best, in the Move Grade's badge colors. Good moves and the
  start position get none, and nor does the position before the open move.
- `Show threat` (beside the step buttons, in Review options on a phone) starts off and remembers the Player's choice on the device. A dashed crimson
  arrow shows the opponent's threat from the desktop's Engine (`engine.threat`, ADR 0007).
  After 1. f3 e5 2. g4 it shows “Black now” and Qh4# instead, even after flipping the board.
  Check it before starting the Review too (see `board-and-engine.md`).
- Import a game continuing beyond threefold repetition or the 50-move rule. All moves must
  be graded on reopen. A Why answer describes the draw claim from that move’s history.
  See `packages/backend/test/recorded-games.test.ts`.
- Who the Review speaks to (#33): at the Player Profile's level and rating (the brief's `level`
  and `rating`), whatever rating the game gives the Player. A game
  from the site the Player's linked account is on that names neither side by that username (a
  friend's games fetched by their username) is someone else's: its briefs have `ownGame: false`,
  the Coach names the sides "White" and "Black", never "you", and `reviews.counted` is 0.
- Except on Thrifty, each key moment's Coach call may ask the desktop's Engine up to
  two questions (see `why-question.md`). The fake Coach asks one each, logged in `coach_questions`
  (`think-deeper.test.ts`).

## Drive

```bash
$C review --game 1        # positionsGraded: 49, coachCalls: 3, overview, moments: Bxf7+ and Bg5 (Mistake)
$C review --game 1        # reopened: true, coachCalls: 0, the same overview
$C db get reviews
$C screenshot --route "#/review/1" --wait 3000
```

Open the summary and choose `Go to move 9… d5, Best`. In `Game moves` pick `11. Bxf7+, Mistake`,
then `Next move`.

## Proof

- `review --game 1` on the default seed reports `positionsGraded: 49` (the start and every move),
  `coachCalls: 3` and lists exactly those two key moments. The Inaccuracies 18. d5 and 24. Bxc5 are in `Game moves` only.
- The overview of game 1 is the fake Coach's recorded reply (`packages/backend/src/verify/recordings/coach.json`),
  starting "Black had little room for error at 9… d5", and names
  `9… d5 (Best)`, `11. Bxf7+ (Mistake)` and `12. Bg5 (Mistake)`. Its `coach_calls` row comes first, job `review-overview`, model
  `opus`, its brief within the 3,500-character budget with `game.standouts` =
  `[9… d5, Black, Best, only]`, and `stripped: []` (`games.test.ts`, "opens with the Coach’s
  overview …").
- In the browser the summary has the overview; `Go to move 9… d5, Best` shows
  `Best on d5`; `Go to move 12. Bg5, Mistake` shows the position before it; after a reload the summary
  has the same text and three buttons, with no new `coach_calls` row (`imported-game.spec.ts`,
  "a Review’s overview › …").
- A move the overview names that its brief doesn't list is stripped (`games.test.ts`, "strips any
  move the overview names …"); a client can't ask for the `review-overview` job (`coach.test.ts`).
- Standout moves on real games, and their size budget with the most moves and longest names:
  `packages/shared/test/key-moments.test.ts`, `packages/shared/test/coach.test.ts` ("a Review
  overview’s brief"); the inline links: `packages/shared/test/overview.test.ts`.
- `reviews` has one row for the game; reopening adds no `review-overview` or `review-moment` rows to
  `coach_calls`.
- After a double click on `Start the Review`: no alert, one `reviews` row.
- The moment 11. Bxf7+ shows 42%, axb4 as best with 49% and, once `Compare moves` is open, Ng5 at 47% and Ne5 at 46%,
  before and after a reopen (`imported-game.spec.ts`, "a Review lists key moments with Move Grades, …").
  The fake Coach explains axb4 as a Mistake without recommending it. In `games.test.ts`, "only
  recommends sound moves …", the brief still has all five candidates, and an older Review saved
  with the two Mistakes among its options reopens with only Ng5, no change to `reviews` or
  `graded_moves`, no Engine search and no Coach call.
- On the `Review board`, from the open moment 11. Bxf7+: `Next move` shows the image `Mistake on f7`,
  then `Best on f7` (11… Rxf7), one symbol at a time; `10. a3` (Good) and `First position` show
  none; 16… Nc6 shows `Inaccuracy on c6`.
- Before 11. Bxf7+ the board shows `Move played: Bxf7+, Mistake` (kind `played`, drawn last) and
  `Engine’s best: axb4` (kind `best`), and the legend lists `played`, `best`; before `5. d4` one arrow,
  `Move played: d4, Best, the Engine’s best`. A Why Question swaps them for the Coach's arrows. The
  browser sends no `engine.*` request for any of it.
- One number per position: `12. Bg5` (the Engine's fourth line) reads 30% in the move list, the
  comparison ("Mistake 30%") and the Coach's answer (`imported-game.spec.ts`, "a Review lists key moments …").
- With Threat on, after 9… d5 of game 1 the arrow names Black's dxc4 or dxe4, exactly what
  `engine.threat` answers for that position (`imported-game.spec.ts`).
- From the open moment 11. Bxf7+, `Next move` shows `Mistake on f7`; from the open
  moment again, `Previous move` shows `10. a3` (`imported-game.spec.ts`, "from an open key moment …").
- On a phone the summary scrolls under a board that stays put, and every move in it can be tapped
  (`imported-game.spec.ts`, "the summary on a phone").
- A pasted game from `[FEN "8/8/8/8/8/4k3/8/R3K3 b - - 0 40"]` lists `40… Kd3`,
  `41. Ra3+`, `41… Kc4`, `42. Kd2` (`imported-game.spec.ts`).
- Leaving a Review being made for the menu and coming back shows its progress, then the key
  moments, with one `review.start` frame and one `reviews` row (`imported-game.spec.ts`,
  "a Review being made …"). Offline, `#/review/1` shows the note and no "Loading the game…", and
  `Start the Review` once the desktop is back (`offline.spec.ts`).
- Reloading mid-Review, with the desktop's Engine held, reopens on "Grading move N of 48…" (N above
  0), never `Start the Review`; it finishes there with its costliest key moment open (or the one in `ply`), two
  `review.start` frames (the second joined the first), one `reviews` row, and one
  `review-overview` and two `review-moment` rows in `coach_calls` (`imported-game.spec.ts`,
  "a Review being made › goes on through a reload …"). A connection dropped with the desktop up
  gets progress on the new connection and finishes with no alert and one Review (`offline.spec.ts`, "… rides out a blip with the desktop
  still up …"). On the protocol: `games.test.ts`, "asked again on a new connection after a drop
  …", "finishes and saves a Review nobody is waiting for …" and "stops a Review when the desktop
  app closes".

## Gotchas

- Starting a new Review needs the desktop. A saved copy can be read offline on this device.
- A Review's Move Grades are the record that counts. They can differ slightly from those shown
  during an Engine Game, which come from the browser's Engine. In verify mode both run
  single-threaded at the same fixed depth.
- Each key moment's brief gets the tempting moves of its position (ADR 0011), from the game's own
  moves: `coach_tempting` has one row per key moment, joined to its `coach_calls` row by `call_id`
  (`tempting-moves.test.ts`).
