# OpenChessCoach interface guidelines

How every screen in OpenChessCoach looks and behaves. Read this before you add or change anything a
Player sees. The rules come from the owner's direction (simpler, chess first, the main elements
always at hand, collapsible where it helps) and from a playtest with three kinds of Player at
desktop and phone sizes ([`docs/research/ui-ux-playtest.md`](../research/ui-ux-playtest.md)).
They were drafted on a Doop canvas, where the layout sketches below come from
([how](#how-these-guidelines-were-made)).

Words follow `CONTEXT.md`: Player, Coach, Engine, Move Grade, Winning Chances, Review, Lesson, Hint,
Why Question, Engine Game.

The [Game and variation studies in Doop](https://doop.design/c/eo4L2d0Z_u) explore a denser
Review and ways of getting to it. The sketches below are working drawings. The app reads the actual game, grades and Coach
notes. A saved position can have different pieces, a different reply or no continuation at all.

## Five principles

1. **The board is the screen.** Every screen with a board is built around it. The board is the
   largest thing on the screen and never scrolls out of view while the Player reads about it, asks
   about it or chooses what to do on it.
2. **Every board can be explored.** Wherever the app shows a position to learn from, the Player can
   move a piece to try their own idea and get back in one step. A board that refuses a move says why.
3. **What the Player needs next is within reach.** The step buttons, the move list and the box to
   ask the Coach sit next to the board, at a fixed place, on every screen. Nothing the Player uses on
   every move lives at the bottom of a long page.
4. **One idea once.** A number, a move or a label appears once per view. Detail the Player needs only
   sometimes (evaluations, more Engine lines, the graph, earlier Coach messages) is collapsed, one
   tap away, and the app remembers whether the Player opened it.
5. **The same thing looks the same everywhere.** One arrow colour means one thing on every screen.
   One button style means one kind of action. Move Grades keep their symbol, word and colour.

## The board frame

Every screen with a board (Board, Engine Game, Lesson, Puzzle, Review) uses the same frame. A
screen fills the frame's slots; it doesn't invent its own layout.

| Slot | What goes in it | Always visible |
| --- | --- | --- |
| **Header line** | What this is, in words: "Review · You had Black · Lost 1-0", "Lesson · Forks · 2 of 5"; at its end the board's tools: Flip board and the screen's one or two others (Show threat, Hint, the "⋯ Game" menu, Next Puzzle) | Yes |
| **Board** | The board, with the Winning Chances bar beside it on desktop and above it on a phone | Yes |
| **Panel** | The screen's content: the Coach, the moves, the key moments, the Lesson text; **Back to the …** at its top while the Player tries their own line | Its top and its thumb bar |
| **Thumb bar** | The panel's foot: ◀ and ▶ either side of the Ask box (⏮ ◀ … ▶ ⏭ on a desktop), the Ask box naming the move it asks about; the step buttons alone where the screen takes no Why Question | Yes, where the screen has steps or a Why Question |

Keep tools off the squares. The general frame uses the thumb bar at the foot of the screen.
[Review in Focus](#review) puts the score and the two immediate choices against the board. Its
desktop tools sit with the players. On an upright phone the moment count opens the notes and
the **Review** menu gives access to board tools and all three sections.

### Desktop (from 821 px wide)

![The board frame on desktop: the board on the left, the panel on the right with its tabs, its content and the Ask box docked at its foot](images/frame-desktop.png)

- The board column is sticky: it stays put while the panel scrolls.
- The panel is as tall as the board column (the viewport less the header) and scrolls inside
  itself. The page itself doesn't scroll on a board screen at 1280 by 800.
- The thumb bar is docked at the foot of the panel, never after the panel's content.
- The move list is in the panel, not under it: a "Moves" tab, or a section at the top of the panel
  on screens that have no tabs.

### Phone (up to 820 px wide)

![The board frame on a phone, as sketched before the thumb bar: header line, bar, board, board bar, then the panel as a sheet with tabs, and the Ask box above the keyboard](images/frame-phone.png)

![The Review on a 393 by 659 phone with the thumb bar: the header line with Show threat and Flip board, the thin Winning Chances bar, the board edge to edge, the panel's tabs and first key moment, and ◀ Ask ▶ at the foot](images/frame-phone-thumb-bar.png)

- Keep the board at the top while the panel scrolls. Give the sheet a grab handle or a named
  control to open it, and a way back to the full board. Use the smaller of `100dvh` and the
  visible viewport with Safari’s controls and keyboard up. At text zoom where the board and
  the panel can no longer fit together, allow vertical flow and keep Ask within reach.
- When the Player needs the full height (reading a moment or the overview, asking a question), the
  sheet comes up: a tap or a swipe on its handle, a swipe up in the panel, or a Why Question. The
  board shrinks to a strip (about 40% of the width). Tapping the strip or tabbing into the
  squares brings it back (`lib/sheet.svelte.ts`).
- Give the board the available width after reserving space for the first decision. A Review
  in Focus uses a narrow left and bottom margin for coordinates. At 393 × 659 CSS pixels the
  target is a 352 px board, two 44 px score rows, the comparison and two 44 px actions. Keep
  the current-position meter at the top. Name the side beside the two after-move percentages.
- Make the entire caption a disclosure button. In a Review, tapping the description opens
  the explanation in place of the score. Keep a playable board above it (304 px at 393 × 659,
  full available width on a tall phone). Long text can scroll between **Less** and the two
  actions. Keep the full sheet available separately through the moment count.
- The header line keeps the screen's name whole, cuts its context short, and shows Flip board and
  Show threat as icons (their names stay). Every tool is at least 44 px square.
- The thumb bar sits at the bottom of the screen: ◀ Ask box ▶, above the keyboard while typing,
  and the answer appears right above it, not in a log further down. ⏮ and ⏭ step aside on a phone
  (Home and End still jump).
- Type is smaller on a phone's board screens (14 px; the Ask box keeps 16 px so iOS doesn't zoom),
  and rules are one device pixel on a retina screen (`--hair`).
- A choice the Player must make on this move (Take the move back or Carry on, Continue, Try another
  move) is shown with its reason in the first screen, never below the fold.

## Exploring a position

Every board that shows a position to learn from lets the Player move pieces: the Review, a Lesson
once it is over, a solved Puzzle, an Engine Game once it is over, and the Board. Not a Lesson in
progress: the next decision's answer stays kept back (ADR 0012), so no free board, Engine grade or
arrow there may show a move the Lesson will ask for.

- A new move on such a board starts a **variation**. The move list indents it under the move
  it branches from. In Focus, Review also aligns it with the original game in two rows. Keep
  **Back to game** beside the continuation or at the top of the panel. It drops the temporary
  line and returns to the same position.
- The browser's Engine grades variation moves on screen, as it does in play (ADR 0007). A Why
  Question about a variation sends only the moves; the desktop's Engine works out the Coach's facts,
  as for every Coach call. While the desktop can't be reached, the Ask box says so instead of
  taking the question.
- Stepping back and playing a different move never deletes the rest of a line without asking. On the
  Board it starts a variation; where a screen keeps only one line, it asks first.
- A Review's "Better" moves, the Board's Engine lines and the moves in the overview are buttons: a
  tap shows the move on the board as a variation.
- Where moving is not allowed (the Engine is to move, a Lesson decision is waiting for the Lesson's
  answer only, a Puzzle before it is solved), a refused move says why in one line beside the board
  ("It's the Engine's move"). It never fails silently.
- Every board has Flip board. The header line says which side the Player had, so a board shown from
  Black's side doesn't look wrong.

## Collapsing and density

Collapse what the Player needs only sometimes. Never collapse the board, its tools, the thumb bar
or a choice the Player must make now.

| Element | Default | Why |
| --- | --- | --- |
| Review overview | Its own tab, marked with a dot until it is read on the first visit | Read once, then it's in the way |
| Key moment | The open one expanded; the others one line each: move, Move Grade, what changed ("48% → 35%") | One moment at a time |
| "Better" moves | The best one as a move button; the others behind "More moves" | The fix, not a list |
| Evaluations (+0.65) | Hidden at the beginner and casual levels; shown small after the percentage at the club level; a setting either way | Two numbers for one idea |
| Engine lines | Top line shown on the Board and in the Review; lines 2 to 5 behind "More lines" | Club players want one; nobody needs five at once |
| Winning Chances graph | Shown on desktop; collapsed to a one-line strip on a phone, which opens it | It costs 180 px on a phone |
| Earlier Coach messages | The latest answer shown; earlier ones behind "Earlier" | The log grows with every move |
| "How moves are written" | A help link next to the first notation the Player meets, not at the foot of the page | Help where it's needed |

A collapsed section always shows its heading and a one-line summary, uses a native `<details>` or a
button with `aria-expanded`, and remembers its state on the device in `localStorage`, read synchronously before the first paint so
nothing jumps, and wrapped in try/catch so a blocked storage only loses the memory, never the
screen. (The offline store in `lib/storage.ts` is asynchronous and holds the pairing token and
games, ADR 0003; it is the wrong place for this.)

## Numbers and words

- **Percentages first, always from one side.** Winning Chances are the number the Player reads. In a
  Review and a Lesson, they are the Player's own ("your winning chances 48% → 35%"). On the Board and
  in Engine lines they are White's, as on Lichess.
- **One sign convention.** Where an evaluation shows, "+" always means White is better, on every
  screen, whoever is to move and whoever the Player is. The percentage stays the Player's own where
  the screen says so; only the evaluation's sign is fixed. Today `evaluation` in
  `packages/shared/src/winning-chances.ts` follows the side the percentage is for, so this rule
  changes that one formatter, not each screen.
- **A label never repeats inside its value.** "Black's winning chances: 68%" is a label and a value;
  inside a sentence it is "68%". This holds for the Coach's text too: what the Coach brief gives the
  Coach is a value, not a label.
- **Each number once per view.** A key moment shows Before and After once. The Coach's paragraph
  explains; it doesn't repeat the numbers above it.
- **Say the move a question is about.** The Ask box's placeholder names it: "Ask why about 11.
  Bxf7+".
- **No internal names on screen.** No Puzzle ids, no "level 1", no model names where a plain word
  will do.
- **Notation with help.** A beginner meets notation with a help link beside it the first time; moves
  in Coach text are buttons that show the move on the board.

## Arrows and marks

One colour, one meaning, on every board. At most two arrows show by default; the rest come on when
the Player asks (the moment's "Show all", Threat, a hovered Engine line).

| Colour | Means | Where |
| --- | --- | --- |
| Orange | The move played. The badge on its square gives its Move Grade | Review, Engine Game, Lesson feedback |
| Green | The Engine's best move | Review, Engine lines, Engine Game Hints that show the move; in a Lesson only where ADR 0012 allows (never a move the Lesson will ask for) |
| Blue | Another good move (the Engine's second choice, or the Coach's alternative) | Review, Board |
| Red, solid | A move that went wrong, when it isn't the move played (the Coach's red) | Review, Lesson feedback, Why Questions |
| Red, dashed | The opponent's threat | Threat, the Blunder pause (the move that wins the piece) |
| Purple | The opponent's reply the Coach points to | Review, Lesson feedback, Why Questions |

Orange connects the played move to its active score cell. A separate orange line traces a
temporary variation. Grades retain their symbol and word. A played move that is also the Engine’s
first choice can share the green arrow.

- Keep each arrow’s accessible name. For the played move and the best alternative, the Review
  comparison serves as the visible legend. Show the full colour key when additional arrows appear.
- Hide the previous move’s grade when Focus illustrates a decision on its starting position.
  Restore the grade when stepping through the game.
- The played move's arrow is drawn last, so another arrow never hides it.
- A threat is dashed as well as red, so it differs from a Blunder's red without relying on colour.
- The Blunder pause draws the move that punishes the blunder (red, dashed), so the reason is on the
  board as well as in words.
- Coordinates are at least 11 px with 4.5:1 contrast against their square, and sit in the corner
  away from the piece.

## Controls

- **One primary action per view**, as a filled button (`button`): Start the Review, Continue, Take the
  move back. Everything else is `secondary`.
- **Board tools are toggles** with `aria-pressed` and a visible on state (filled), and say what they
  do: "Show threat", not "Threat". A tool that is on says so on every screen it carries over to.
- **Destructive actions go behind a menu and a confirmation**: Resign, New game, New board, Offer a
  draw sit in a "⋯ Game" menu, away from Hint and the step buttons.
- **A disabled button says why**, in its title and next to it ("Hint comes back once you've decided
  on the take-back").
- **Keyboard play** takes one Tab stop on the board. Inside it, the arrows follow the
  screen, Home and End go to either end of the row, Enter or Space selects and plays, and
  Escape cancels. Tab leaves the squares. Outside them, and after a click, tap or drag, ← →
  Home End step moves, including in a game in progress. Tabs and the graph keep their own keys.
  F flips the board. Enter in the Ask box sends.
- **Touch**: every target is at least 44 by 44 px; nothing depends on hover.

## Waiting and feedback

- The Coach's status says what it is doing ("The Coach is reading the Engine's lines…") whenever a
  job runs. "Coach ready" shows only when nothing runs.
- An answer appears where the Player is looking: above the Ask box, next to the board, never further
  down the page.
- Long jobs (a Review) show what is ready as soon as it is ready: the first key moment before the
  last.

## Navigation and the main menu

Working sketches in Doop

| Screen | Phone | Desktop |
| --- | --- | --- |
| Main menu | [Return to the table](https://doop.design/i/wTHegJBm3o.png?scale=2) | [Latest game beside the next activity](https://doop.design/i/e5rONmJ7aQ.png?scale=2) |
| Learn | [Exercise list](https://doop.design/i/wu0ublO-lM.png?scale=2) | [Lesson beside the exercises](https://doop.design/i/iTrOSyoJbn.png?scale=2) |
| Games | [Game rows](https://doop.design/i/qKI7xKrRDb.png?scale=2) | [Game table](https://doop.design/i/staT-aGzRQ.png?scale=2) |
| Getting started | [Player level](https://doop.design/i/bO_tccNY9S.png?scale=2) | Same controls in one reading column |
| Play | [Engine Game](https://doop.design/i/Q7MPMlGXtG.png?scale=2) | Larger board beside the controls |

- The main menu leads with one next activity. Continue a game saved on this device or
  offer the next Lesson. A full-width row opens each of **Learn**, **Play a game** and
  **Review your games**. Separate groups with thin rules. Save solid green for the main action.
- The latest game's score shows both names, the result and a direct link to the Review. On a
  desktop, use the extra width for a position from the game, with a link to explore it on the Board.
  On a phone, use just the summary the menu already fetched. Keep the preview out of blind practice.
- The header keeps the Board, Player Profile and Settings within reach. On a phone with an
  active board, **Navigation** opens the links in a dialog. Escape returns to its button.
- The game list comes before the import forms, which collapse to one "Import more games" button once
  the Player has games. Losses look different from wins, and the list filters by result.

## Screen recipes

### Review

[Phone, selected moment](https://doop.design/i/T0sy4TYAmI.png?scale=2) ·
[Open explanation](https://doop.design/i/wYy4y4cY7R.png?scale=2) ·
[Phone, variation](https://doop.design/i/B6_R_PlbAU.png?scale=2) ·
[Read the reply](https://doop.design/i/MEW0exMWR3.png?scale=2) ·
[Keyboard open](https://doop.design/i/z56Men8VOJ.png?scale=2) ·
[Phone turned sideways](https://doop.design/i/Tn51BA2d8q.png?scale=2) ·
[Desktop, selected moment](https://doop.design/i/jn0h2bjQWk.png?scale=2) ·
[Desktop, variation](https://doop.design/i/5QSGWjrx_F.png?scale=2)

- **Focus** opens with a board and one panel. On a wide desktop, **Analysis** adds the complete
  game record and the saved Engine lines. Keep the chosen layout and panel size across visits.
  Resizing must preserve the position, the selected section and any unsent question.
- **Moments** is the first tab. **Moves** contains the game and **Overview** appears when
  available. A finished Review opens the first moment. A saved Review reopens with its rows
  closed. The moment count shows the selected moment and the total. The arrows next to it
  choose moments. The controls beside Ask step through individual moves.
- On opening a moment, show the position *before* the selected move. Align the recorded White
  and Black moves by turn number. Select a score cell to inspect the resulting position. Give
  the same side’s winning chances after each candidate in **Played** and **Best**. The desktop
  graph tracks the position on the board from White’s perspective. On phones it lives in Moves.
- Give the short table one Tab stop. The arrow keys move between its cells and Enter
  chooses one. The complete move list also has one Tab stop, with Left and Right stepping
  through the positions. Escape closes a description or leaves a variation.
- **Try** or a different move on the board leads to **Your line**. The two rows now compare
  **Game** and **Yours**, aligned by half-move. Show a saved Engine reply only when the selected
  path matches the stored line and the reply is still legal. Keep the score and reply out of
  blind practice. Preserve a route back after every step.
- Tap the comparison or short description to read the full explanation under the same
  playable board. Keep **Less** and the actions in view as long text scrolls. With larger
  browser text, let the two rows of a variation scroll sideways together. Keep the page
  itself within the browser window, including the phone’s safe areas.
- Keep the board and the choices together at browser sizes. A swipe up or a tap on the moment
  number opens the notes. **Ask why** focuses the question without sending it. Keep the field
  above the software keyboard, with the comparison beside the board where space permits.
  Return from the notes by tapping the board strip or the panel control. Turning a phone
  sideways puts the question field beside the board. Keep **Try** visible above it. On the
  shortest screens, keep the two choices when the surrounding moves no longer fit.

### Lesson

- Panel: the part's title and key idea, the decision prompt, then the feedback for the last move,
  with Continue or Try another move as the first thing under it.
- The board takes the Lesson's moves only while a decision waits; arrows and highlights follow
  `lessonArrows` and `lessonHighlights` in `lib/arrows.ts` (ADR 0012).
- After a decision's feedback, the board scrolls nowhere: Continue keeps the board where it was.
- At the end, "What you learned" and the next Lesson, with the final position free to explore.

### Engine Game

- Header line tools: Hint, Show threat, Flip board and the "⋯ Game" menu (Offer a draw, Resign, New
  game), which opens downwards. The step buttons in the thumb bar, during play and after.
- The Blunder pause appears in the panel's first screen on a phone, with the punishing move drawn on
  the board; it takes the step buttons' row until the Player chooses.
- During play the step buttons and arrow keys show earlier positions while the game waits at its
  latest. A bar at the top of the panel says "Looking at 8. Bb3", where there is room what the
  Engine played meanwhile, and offers Back to the game; the board stays put when the Engine moves.
  Hint and Show threat go until the Player is back.
- A move on an earlier position starts the Player's own line. It shows no Move Grades and no Winning
  Chances until the Player presses Analyze in the same bar, which grades it, draws the Engine's best
  move and asks the Coach once.
- The finished game's card: the result, one line ("12 moves · 1 Mistake, 1 Inaccuracy"), then
  Review this game and New game, all in the first screen of a 390 by 664 phone. Nothing the Coach
  said during play stays.

### Board

- Panel tabs: **Lines** (the top Engine line, then "More lines"), **Moves** (with variations), **Coach**.
- Engine lines are buttons; a hover or tap previews the line on the board.

### Puzzle

- The Puzzle's Theme in the header line, a Hint before "Show the solution", and the solved position
  free to explore.

## Tokens

The existing tokens in `packages/web/src/app.css` stay: `--bg`, `--panel`, `--text`, `--muted`,
`--line`, `--accent`, `--danger`, with their dark-mode values, `--board-max` and `--screen-max`. New
work adds tokens there instead of literal colours:

- Inter, served with the app under the [SIL Open Font License](../../packages/web/public/fonts/Inter-OFL.txt),
  for headings and body type. Align numeric scores and chances with tabular figures.
- `--square-light` (ivory), `--square-dark` (sage), `--branch`, `--branch-text` and `--branch-soft`.
  Keep dark-mode text legible without inverting piece colours.
- `--arrow-played` (orange), `--arrow-best`, `--arrow-alt`, `--arrow-threat`, `--arrow-reply`,
  which every arrow takes through its kind in `lib/arrows.ts` (`ARROW_LOOK`). The Coach's brushes
  map onto them: green best, blue another good move, red a move that went wrong (solid, not
  dashed), yellow the opponent's reply, and the played move uses orange.
- `--app-head` (the header's height) and `--board-cap` (the largest board), from which the frame
  sizes the board to fit one screen on desktop.
- `--tap: 44px`, the smallest touch target.
- `--coord-size: 11px` for the coordinates, whose colours keep 4.5:1 on their square.

## Checking a screen against these guidelines

A PR that changes what a Player sees checks these, at 1280 by 800 and 390 by 844, in its evidence:

- [ ] The board is fully visible in the first screen and stays visible while the Player reads the
      panel, opens a section or types a question.
- [ ] The Ask field or its **Ask why** control is visible without scrolling the page.
- [ ] A move on any board that shows a position to learn from either plays as a variation or says
      why it can't.
- [ ] Repeated moves and numbers agree across the board, score, graph and comparison.
- [ ] Arrows use the colour table, show a legend, and the played move's arrow is on top.
- [ ] One primary button per view; destructive actions are behind a menu and a confirmation.
- [ ] Every collapsed section shows a heading and a one-line summary.
- [ ] Touch targets are at least 44 px on a phone.

## How these guidelines were made

1. Three playtesters used the app as a beginner, a casual improver and a club player at desktop and
   phone sizes ([`docs/research/ui-ux-playtest.md`](../research/ui-ux-playtest.md)).
2. The findings and the owner's direction went onto a canvas in
   [Doop](https://github.com/kgoedecke/doop), run locally and driven by Claude Code over Doop's MCP
   server: the owner's direction as saved decisions, these guidelines as the canvas's style guide,
   the current screens as reference frames, and the layout sketches as frames reviewed with Doop's
   screenshot checkpoints.
3. The sketches in `images/` are Doop frame exports. They show where things go, not how they look:
   colours, type and spacing stay with `app.css`.

When the guidelines change, change this file in the same PR as the screens it affects, and keep the
sketches in step.
