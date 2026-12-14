# Review

Every move of a game graded by the desktop's Engine (ADR 0007), then the Coach's overview of the
whole game (one call, unless Settings turn it off), then the key moments (the worst few of the
Player's moves) explained by the Coach, one call per moment. A saved Review reopens with no Coach
call.

**Reached from:** Main menu → `Review your games` (`#/games`) → `Review: …`, the end of an Engine Game (`Review this game`), or
`#/review/<gameId>`.

## Sub-features

- On a phone, reopen the saved Review of game 1 with its moments closed. All three practice
  buttons fit between the tabs and Ask at 390×844. At 393×659 and 375×548 scroll the list to
  its end. Each button is fully tappable with the board still in view (`imported-game.spec.ts`,
  “saved Review practice fits between the tabs and Ask on a phone”).

- [Would you still play it?](same-move.md) checks whether a move from the Player’s own game
  would have worked after a different opponent move. Only the button on the Moments tab starts
  this search. Back to Review restores the open moment, position, orientation and unsent question.

- Key moments can teach [a move within reach](why-question.md) from the game's history and
  the same rating source as its tempting moves. Check `coach_calls`: at most one `withinReach`
  candidate per moment, none on the overview and no extra Coach call (`tempting-moves.test.ts`).

- `Start the Review`: grading progress as the desktop reports each position analysed, then the
  overview streams ("The Coach is writing an overview of the game…", from the moment the desktop
  starts on it), then the key moments ("The Coach is explaining the key moments…", from the moment
  it starts on the first one), and the region `Key moments` shows. The button is disabled from the
  first click, and a second `review.start` for a game whose Review is being made waits for that
  one, so a double click makes one Review with no error.
- Switch sides: check `Switch sides first` before starting, or choose `Switch sides` on a saved
  Review's Moments tab. Only moments with at least two graded replies qualify. In game 1, play
  Black after 11. Bxf7+ with no arrows, game continuation or Coach text. Try Kxf7: compare 52%
  with Rxf7's 65% for Black. Play on after either as White, ask why, and go back without changing
  the game. `e2e/journeys/switch-sides.spec.ts` covers desktop and phone. Verify mode has no
  local Maia prediction; the second Engine line stands in, never a remote guess.
- [Check move order](move-order.md) looks through the Player’s successful moves on request,
  even when the Review has no key moments. The practice leaves the Review unchanged.
- A Review being made goes on while the Player is on another screen: coming back (inside the
  app, no reload) shows its progress again, not `Start the Review`, and it finishes there with no
  second `review.start` (the device keeps the request in `packages/web/src/lib/review-runs.svelte.ts`).
- A Review being made outlives the page too: a reload or a closed tab leaves the desktop to finish
  and save it, because a Review stops only when the desktop app closes, never with the connection
  that asked for it. Reopened while it is being made (`review.get` says `beingMade`), the screen
  asks again, which joins it: "Grading move N of 48…" from where it has got to, then the key
  moments, with no `Start the Review`.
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
  game, with no key moment to walk through: …"), or a longer loss or draw ("None of your moves was
  graded Inaccuracy or worse while the game was still open, …").
- The step buttons step from the position on the board: from an open key moment (the position
  before its move) `Next move` plays that move and `Previous move` goes one move back.
- The default Review layout is **Focus**. Desktop players flank the board above and below. Use
  the opening button for game details. A phone puts **Review** and the moment arrows at the top.
  Its **Review** menu gives the game details and the sections. On a wide desktop **Analysis**
  adds the full game record and saved lines. Selecting **Focus** returns to a single panel.
  Resizing the screen or switching the layout preserves the position and question draft.
- The score in an open moment aligns the recorded White and Black moves by turn. A score cell
  steps to the resulting position. The board starts before the selected move. The comparison
  shows the same side's chances after each choice. The graph follows the position on the board
  and remains in White's perspective when the Player flips the board.
- At 375×548 the score shows the active move between adjacent plies in one row. Check that
  each 44 px target names its side and turn. Left and Right select one ply at a time. The board
  stays 306 px wide when trying the alternative and 241 px wide when reading its explanation.
- The table `Moves around this moment` and the long move list each take one Tab stop.
  In the table, arrow keys choose a cell and Enter takes the board to it. In the move list,
  Left and Right step through the game. On a phone pull the panel up, then drop it. The
  current row and the board must still agree, including on returning to the initial position.
- The panel has three tabs, `Moments` (the key moments, the default), `Moves` (the move
  list; on a phone the graph too) and `Overview` (when the Review has one). Until the Player opens
  it on a first visit to a Review, the tab is `Overview, not read yet`, with a dot; on later visits
  (remembered per game) just `Overview`. The tabs are `PanelTabs.svelte`, shared with the Board's
  (see `board-and-engine.md`): Tab reaches the picked tab only, and once the keyboard brought the
  focus there, ← → Home End move between the tabs; after a tab is clicked, ← → still step the
  board.
- In a key moment on the Player's own side, opening “Ask about this move” makes no call.
  Choosing an attack, missed reply or rushed move sends one Why Question. In `coach_calls`, check
  its `question` and `move` against the choice and the open moment. Stepping away or trying a
  variation hides the choices; Back to the game restores them (`imported-game.spec.ts`).
- At 393×659 open 11. Bxf7+. The header reads **Before 11. Bxf7+** and **White to play**.
  Check that White's bishop is still on c4. The Best arrow starts with a ring. The two
  percentages share the label **White’s winning chances**. Try **axb4** and check that
  a3 and b4 have contrasting corner marks. **Back to game** restores the header and board.
  Tap either the comparison or the short description, including
  the arrow. The explanation replaces the score, the board stays playable at 304 px and
  both actions remain visible. **Less** restores the 352 px board and score. At 390×844
  both boards stay 350 px wide. Try **axb4** and open its description to read the stored
  Engine line. Advancing to **…exf3** closes the description.
- In the first game, check the two consequences beneath the moves in the open phone note
  and on desktop. The rook takes the bishop after **11. Bxf7+**. The **11. axb4** line
  describes **…exf3** and **Qxf3**. **Coach’s notes** opens the original saved response.
  At 393×659 press End in a long response, then tap **Compare moves** while the text
  is still scrolling. The comparison starts at the top with its first line fully visible.
  The board and draft stay put and there is no additional Coach call. Close and reopen
  the note, then change moments. Each opens with its own explanation.
  When the recorded moves cannot establish a trade, the saved response is shown directly.
  The desktop question field remains in the dock (`review-score.spec.ts`).
- Check a 390×844 screen with 59 px above the app and 34 px below it for the phone’s safe areas.
  Enlarge browser text to 150% at 393×659 and 200% at 320×568. Keep both moment arrows,
  the active choice and its reply in view. Tap the description in each position. The page
  stays put while a long explanation or a wide variation can scroll within its own space.
- In a phone's selected moment, the moment count opens the full notes. **Ask why** focuses
  the field without sending a question. The small board and comparison stay above a short
  software keyboard. Turn the phone sideways and back. The same field must keep focus
  and an unsent draft. Tapping the board strip returns to the full board.
- At 667×375, inspect the comparison, the original position, **Try axb4** and the docked
  question field. At 568×320, the comparison stays while the surrounding moves fall away.
  Open the description and scroll it to the end. No move should be played. Escape closes it.
  Use Enter on **Try axb4**. Focus follows the branch to **Back to the game**. Escape
  restores the board and puts the keyboard on a3.
- In game 1 open **11. Bxf7+**. The score contains 10. a3 dxe4, 11. Bxf7+ Rxf7 and 12. Bg5
  Qd5. Choose **Try axb4** (accessible name **Try axb4 48%**). Under **Your line**, Game
  and Yours split after 10… dxe4. Choose **Play …exf3** followed by **Play Qxf3**. Each
  move uses the stored Engine continuation. **Back to game** restores the same open moment
  and puts the variation's answers under **Earlier**. A different legal move leaves the
  saved path. Blind practice must never reveal the original reply or the continuation.
- A moment draws the move played and the best (all its arrows when it has neither). **Show
  all N arrows** adds the others while the Coach's own arrows are absent.
- On a phone held upright the panel is a sheet under the board: the grab handle `Pull the panel up`
  / `Let the panel down` (`aria-expanded`), a swipe up in the panel or a wheel turned down pulls it up, the board
  shrinks to a strip beside its bar, and the strip, the button `Show the board full size`, brings it
  back. Asking a Why Question pulls it up so the answer has room, on every board screen; trying a
  better move lets it down so the move shows on the full board. At Safari's sizes (402×714 to
  440×790) the page is exactly the screen: nothing pans sideways or scrolls behind the panel.
- The move list numbers moves from the game's start position, so a game set up from a position
  (`[SetUp "1"]`, `[FEN …]`) reads `40… Kd3`, `41. Ra3+`, as the key moments and the graph do.
- The overview, the region `Overview` on its tab: how the Player played, where it went
  wrong, how the opponent played and the moves that stood out on both sides. Its brief (job
  `review-overview`, on the Review moments' model) holds each side's Move Grade counts, the key
  moments with the Engine's best move instead, and up to eight standout moves
  (`pickStandouts` in `packages/shared/src/key-moments.ts`): both sides' Mistakes and Blunders, and
  Best moves where every other move the Engine listed was a Mistake's worth worse (`only: true`),
  never a recapture or a move once the game was decided. There is no Move Grade above Best. The
  guard lets it name only those moves and the key moments' better moves, and draw nothing. Each
  game move it names is a button `Go to move <N. SAN>, <Move Grade>`, inline in its text, that
  puts the board on the position after that move, as the move list does; a named move its text
  doesn't write with its number is listed after the text. The overview may write the Review's one
  Player Profile note; when it writes none, or one the Profile already has, the last key moment
  still may. The note is saved with the Review, so a Review that fails part way leaves none
  (`games.test.ts`). A game with no moves
  gets no overview and no Coach call. Saved with the Review
  (`reviews.overview`, JSON), it reopens with no Coach call; a Review saved before there were
  overviews, or made with the overview off, has none (`overview: null`).
- Settings → `Reviews` → `Open each Review with the Coach’s overview of the whole game` (on by
  default). Off, a Review is its key moments only and makes no `review-overview` call; turning it
  on later doesn't give a saved Review an overview.
- Each key moment is one row: a button `Show moment: move N. <SAN>, <Move Grade>` with a Move
  Grade badge and the Player's Winning Chances before and after their move ("48% → 35%",
  `data-testid="chances-change"`; evaluations only at the club level, a forced mate as a mate
  phrase). The visually hidden `chances-before` / `chances-after` lines keep the long form
  ("Before: White’s winning chances: 48%"). The open row shows the Coach's explanation,
  "Better" with the best move as a button ("Try axb4 48%", its name the same), which plays it on
  the board as a variation from the position before the moment. Only unplayed moves graded Best
  or Good qualify, up to three in Engine order. Each extra choice has its own Try button behind
  `More moves`, which appears only when there is another sound choice. An older saved Review
  uses its full saved Engine lines for the same selection, leaving the saved Review untouched.
  The first moment is open on load.
  Winning Chances come from the Review's own graded moves: no new data and no Engine run. The
  `Show moment` button opens the moment on the board (the position before the move, with the
  Coach's arrows; `aria-pressed` true) and a second click closes it.
- Review arrows on every move the board shows, drawn from the Review's graded moves with no
  Engine run. The img `Move played: <SAN>, <Move Grade>` in orange (`data-kind="played"`, drawn
  last) and the img `Engine’s best: <SAN>` in green (`best`), or one `Move played: <SAN>, <Move
  Grade>, the Engine’s best` when they are the same move. Each arrow colour has one meaning
  (`packages/web/src/lib/arrows.ts`) uses orange for the played move, green best, blue other good move, red dashed
  threat, solid red a move that went wrong, purple the opponent's reply. The list `Arrow colours` under the board names the ones it shows. While a key moment is open, or the Coach has answered a Why
  Question on this move, only the Coach's arrows (`Arrow <from> to <to> (<kind>)`, such as `(best)`; an arrow on the move played is orange) show: no
  Review arrows and no threat arrow.
- The meter `Winning Chances bar: …` beside the board (see `board-and-engine.md`), with the
  Player's side at the bottom. It follows the board through the game from the Review's own
  graded moves: no Coach call and no Engine run. One number per position: the bar, the graph and a
  key moment's "Before" and "After" all read `scoreAfterPly` (`packages/shared/src/position-score.ts`),
  the score that graded the move reaching the position (the Engine's best line at the start), so
  they always agree with each other and with the Move Grades. An open key moment shows the position
  before its move, so the bar there agrees with the moment's "Before". Until the Review is done it reads
  `Winning Chances bar: shown once the Review is done`.
- The move list with every Move Grade, kept scrolled to the current move; a Why Question on any move.
- The step buttons and Lichess's keys for them (← → one move, Home or ↑ the start, End or ↓ the
  end; see `board-and-engine.md`), with or without a Review. On the graph's slider its own keys
  win: there ↑ is a step forward (`imported-game.spec.ts`, "in a Review, the arrow keys step …").
- Move Grade symbols on the board: stepping to a graded move (either side's) draws its symbol in
  the corner of the square it landed on, an image named like `Mistake on f7`: `?!` Inaccuracy, `?`
  Mistake, `??` Blunder, a star for Best, in the Move Grade's badge colors. Good moves and the
  start position get none. Focus hides the previous move’s symbol when it illustrates an
  upcoming decision. The graph and bar still describe the position on the board.
- The Winning Chances graph, under the board: the figure `Winning Chances graph` plots White's
  Winning Chances for every position of the game (the start, then after each move), as on Lichess,
  from the Review's own graded moves: no Coach call and no Engine run, so a saved Review shows it on
  reopening. Winning Chances run from 0 to 100, so a mate or a huge evaluation never flattens the
  rest. Mistakes and Blunders by either side are buttons in their Move Grade's color, named like
  `Mistake by White, move 11`; Inaccuracies are not marked. A click on a mark, or anywhere on the
  slider `Move on the Winning Chances graph` (arrow keys, Home and End too), jumps the board there.
  The current move is the image `Current position: 12. Bg5: White’s winning chances: 19%`, and a
  hover or tap reads the point under the pointer below the graph.
- `Show threat` (off by default, remembered on the device): a red dashed arrow with the opponent's threat in
  the position on the board, from the desktop's Engine (`engine.threat`, ADR 0007); see
  `board-and-engine.md`. Works before the Review is started too.
- The Player Profile's Move Grade counts update, and the Coach may add one note.
- Who the Review speaks to (#33): at the Player Profile's level, or, with `Pitch each Review at the
  game’s rating` on in the Player Profile, at the band of the rating the game gives the side the
  Review follows (the brief's `level` and `rating`; Maia-3 reads the game's ratings too). A game
  from the site the Player's linked account is on that names neither side by that username (a
  friend's games fetched by their username) is someone else's: its briefs have `ownGame: false`,
  the Coach names the sides "White" and "Black", never "you", and it writes no Coach note and
  counts no Move Grades (`reviews.counted` is 0, so deleting the game takes nothing back).
- With Think deeper on in Settings, each key moment's Coach call may ask the desktop's Engine up to
  3 questions (see `why-question.md`); the fake Coach asks one each, logged in `coach_questions`
  (`think-deeper.test.ts`).

## Drive

```bash
$C review --game 1        # positionsGraded: 49, coachCalls: 5, overview, moments: Bxf7+ and Bg5 (Mistake), d5 and Bxc5 (Inaccuracy)
$C review --game 1        # reopened: true, coachCalls: 0, the same overview
$C db get reviews
$C screenshot --route "#/review/1" --wait 3000
```

Browser, after the Review: `Go to move 9… d5, Best` in the region `Overview`; `Move 11. Bxf7+,
Mistake` in the list `Moves`, then `Next move`. A Review without the overview:
`$C settings --review-overview off`, then `$C review --game 1` (`overview: null`, `coachCalls: 4`).

## Proof

- `review --game 1` on the default seed reports `positionsGraded: 49` (the start and every move),
  `coachCalls: 5` and lists exactly those four key moments.
- The overview of game 1 is the fake Coach's recorded reply (`packages/backend/src/verify/recordings/coach.json`),
  starting "Your opening went well, and your opponent had to find 9… d5 there", and names
  `9… d5 (Best)`, `11. Bxf7+ (Mistake)`, `12. Bg5 (Mistake)`, `18. d5 (Inaccuracy)` and
  `24. Bxc5 (Inaccuracy)`. Its `coach_calls` row comes first, job `review-overview`, model
  `sonnet`, its brief within the 3,500-character budget with `game.standouts` =
  `[9… d5, Black, Best, only]`, and `stripped: []` (`games.test.ts`, "opens with the Coach’s
  overview …"). `coach_notes` has the overview's note, and no key moment's brief allows one.
- In the browser the overview streams before the key moments; `Go to move 9… d5, Best` shows
  `Best on d5` and the graph at `9… d5`; `Go to move 12. Bg5, Mistake` shows `Mistake on g5` and
  `Current position: 12. Bg5: White’s winning chances: 19%`; after a reload the region `Overview`
  has the same text and five buttons, with no new `coach_calls` row (`imported-game.spec.ts`,
  "a Review’s overview › opens the Review, …").
- With the overview off in Settings (`settings` row `reviewOverview: false`), `#/review/1` shows
  four key moments and no region `Overview`, and `coach_calls` has four `review-moment` rows and
  nothing else; ticked again, the saved Review still has none (`imported-game.spec.ts`,
  "a Review’s overview › turned off in Settings, …"; `games.test.ts`).
- A move the overview names that its brief doesn't list is stripped (`games.test.ts`, "strips any
  move the overview names …"); a client can't ask for the `review-overview` job (`coach.test.ts`).
- Standout moves on real games, and their size budget with the most moves and longest names:
  `packages/shared/test/key-moments.test.ts`, `packages/shared/test/coach.test.ts` ("a Review
  overview’s brief"); the inline links: `packages/shared/test/overview.test.ts`.
- `reviews` has one row for the game; reopening adds no `review-overview` or `review-moment` rows to
  `coach_calls`.
- After a double click on `Start the Review`: no alert, one `reviews` row, and `grade_counts`
  counted once.
- `grade_counts` has rows for Italian Game.
- The `Winning Chances graph` marks exactly `Mistake by White, move 11` and
  `Mistake by White, move 12`, before and after a reopen. Clicking `Mistake by White, move 12`
  shows `Mistake on g5` on the board and `Current position: 12. Bg5: White’s winning chances: 19%`;
  `Next move` moves it to `12… Qd5: White’s winning chances: 16%`; a click on the graph's left
  edge goes back to `Start: White’s winning chances: 53%` (`imported-game.spec.ts`, "a Review
  lists key moments …"). Marks for Black, mates and huge evaluations are covered on real games in
  `packages/shared/test/winning-chances-graph.test.ts`.
- The moment 11. Bxf7+ shows `48% → 35%`, `Try axb4 48%` and, under `More moves`, `Try Ng5 44%`
  and `Try Ne5 44%`, before and after a reopen. At 12. Bg5 only `Try Ng5 34%` remains, with no
  `More moves` (`imported-game.spec.ts`, "a Review lists key moments with Move Grades, …").
  The fake Coach explains axb4 as a Mistake without recommending it. In `games.test.ts`, "only
  recommends sound moves …", the brief still has all five candidates, and an older Review saved
  with the two Mistakes among its options reopens with only Ng5, no change to `reviews` or
  `graded_moves`, no Engine search and no Coach call.
- On the `Review board`: `Move 11. Bxf7+` shows the image `Mistake on f7`; `Next move` shows
  `Best on f7` (11… Rxf7) and then `Mistake on g5` (12. Bg5), one symbol at a time;
  `Move 10. a3` (Good) and `First position` show none; 16… Nc6 shows `Inaccuracy on c6`.
- On `#/review/1` after the Review, move `11. Bxf7+` shows `Move played: Bxf7+, Mistake` (kind
  `played`, drawn last) and `Engine’s best: axb4` (kind `best`), and the legend lists `played`, `best`; `5. d4` shows one arrow,
  `Move played: d4, Best, the Engine’s best`. `Show moment: move 11. Bxf7+, Mistake` swaps them for
  the Coach's arrows; clicking it again brings them back. After a reload they show again and the
  browser sends no `engine.*` or `review.start` request.
- After a reopen the Winning Chances bar reads `White’s winning chances: 53%` at the start, 48%
  at the moment 11. Bxf7+, 35% one move on and 4% at the last position, with no new
  `coach_calls` row (the same journey).
- One number per position (`imported-game.spec.ts`, "a Review shows one number per position, …"):
  after 12. Bg5 (the Engine's fourth line) the bar, the graph's current point and the moment's
  `After 12. Bg5: White’s winning chances: 19%` all read 19%. With Threat on, `Move 10… dxe4`
  shows `Best on e4`, the graph at `10… dxe4` (48%) and one threat arrow; opening
  `Show moment: move 11. Bxf7+, Mistake` hides that symbol, keeps the graph point and bar, shows the Coach's
  arrows and no threat arrow; closing it shows `Mistake on f7` and `11. Bxf7+` (35%).
- With Threat on, after `Move 9… d5` of game 1 the arrow names Black's dxc4 or dxe4, exactly what
  `engine.threat` answers for that position (`imported-game.spec.ts`).
- From the open moment 11. Bxf7+ (graph at `10… dxe4`), `Next move` shows
  `Current position: 11. Bxf7+: White’s winning chances: 35%` and `Mistake on f7`; from the open
  moment again, `Previous move` shows `10. a3` (`imported-game.spec.ts`, "from an open key moment …").
- At 390×844 and 1280×800, picking any key moment or move leaves the whole `Review board` and the
  Ask control or its field on screen. The page never scrolls the board away (`imported-game.spec.ts`, "the
  board never scrolls away …").
- A pasted game from `[FEN "8/8/8/8/8/4k3/8/R3K3 b - - 0 40"]` lists `Move 40… Kd3`,
  `Move 41. Ra3+`, `Move 41… Kc4`, `Move 42. Kd2` (`imported-game.spec.ts`).
- Leaving a Review being made for the menu and coming back shows its progress, then the key
  moments, with one `review.start` frame and one `reviews` row (`imported-game.spec.ts`,
  "a Review being made …"). Offline, `#/review/1` shows the note and no "Loading the game…", and
  `Start the Review` once the desktop is back (`offline.spec.ts`).
- Reloading mid-Review, with the desktop's Engine held, reopens on "Grading move N of 48…" (N above
  0), never `Start the Review`; it finishes there with its first key moment open, two
  `review.start` frames (the second joined the first), one `reviews` row, and one
  `review-overview` and four `review-moment` rows in `coach_calls` (`imported-game.spec.ts`,
  "a Review being made › goes on through a reload …"). A connection dropped with the desktop up
  gets progress on the new connection and finishes with no alert and one Review (`offline.spec.ts`, "… rides out a blip with the desktop
  still up …"). On the protocol: `games.test.ts`, "asked again on a new connection after a drop
  …", "finishes and saves a Review nobody is waiting for …" and "stops a Review when the desktop
  app closes".

## Gotchas

- Reviews grade on the desktop's Engine, never in the browser, so a Review needs the desktop.
  The browser and coachctl only ask for it.
- A Review's Move Grades are the record that counts. They can differ slightly from those shown
  during an Engine Game, which come from the browser's Engine. In verify mode both run
  single-threaded at the same fixed depth.
- Each key moment's brief gets the tempting moves of its position (ADR 0011), from the game's own
  moves: `coach_tempting` has one row per key moment, joined to its `coach_calls` row by `call_id`
  (`tempting-moves.test.ts`).
