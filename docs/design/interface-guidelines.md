# OpenChessCoach interface guidelines

How every screen in OpenChessCoach looks and behaves. Read this before you add or change anything a
Player sees. The rules come from the owner's direction (simpler, chess first, the main elements
always at hand, collapsible where it helps) and from a playtest with three kinds of Player at
desktop and phone sizes ([`docs/research/ui-ux-playtest.md`](../research/ui-ux-playtest.md)).
They were drafted on a Doop canvas, where the layout sketches below come from
([how](#how-these-guidelines-were-made)).

Words follow `CONTEXT.md`: Player, Coach, Engine, Move Grade, Winning Chances, Review, Lesson, Hint,
Why Question, Engine Game.

## Five principles

1. **The board is the screen.** Every screen with a board is built around it. The board is the
   largest thing on the screen and never scrolls out of view while the Player reads about it, asks
   about it or chooses what to do on it.
2. **Every board can be explored.** Wherever the app shows a position to learn from, the Player can
   move a piece to try their own idea and get back in one step. A board that refuses a move says why.
3. **What the Player needs next is within reach.** Keep the step buttons, the moves and the way to
   ask the Coach beside the board. On the phone Scoresheet, one tap opens the Ask box.
4. **One idea once.** Give each fact one home. A move can identify a row in the game, head its
   explanation and label a playable choice. Keep the explanation focused on what changes on the
   board. Put optional detail one tap away.
5. **The same thing looks the same everywhere.** One arrow colour means one thing on every screen.
   One button style means one kind of action. Move Grades keep their symbol, word and colour.

## The board frame

The Board, Engine Game, Lesson, Puzzle and Second chances use the frame below. A Review is the
[Scoresheet](#scoresheet): it puts moves and explanations on opposite sides of the board on
desktop. On a phone it keeps the board playable above the expanded description.

| Slot | What goes in it | Always visible |
| --- | --- | --- |
| **Header line** (`Mast.svelte`) | The way back, the screen's name and, with it, where the Player is ("Decision 2 of 8"). At its end, on a desktop, the board's tools: Flip board and the screen's one or two others (Show threat, the "⋯ Game" menu). On a phone, one **⋯** menu | Yes |
| **Board** | The board, with the Winning Chances bar beside it on desktop and above it on a phone | Yes |
| **Panel** | The screen's content: the Coach, the moves, the Lesson text; **Back to the …** at its top while the Player tries their own line | Its top and its thumb bar |
| **Foot** | What to do now. While the Player is to answer: one bar with Hint or Show me, and Try again after a miss. Once answered: Ask why (not with the Coach off), ◀, ▶ and Next. Where there are two ways on, both: Lesson’s move and Try another move, Carry on and Take the move back; the one to try first is filled. On the Board: ◀ and ▶ either side of the Ask box (⏮ ◀ … ▶ ⏭ on a desktop), the Ask box naming the move it asks about; the step buttons alone where the screen takes no Why Question | Yes, where the screen has steps or a Why Question |

Nothing stands between the board and the panel: the tools sit on the header line, out of the way
of the squares, and the buttons at the foot of the screen, where a thumb rests.

**Rows of moves** (`MoveRow.svelte`) say what was played: **Game**, **Yours** and **Best**, each one
line that scrolls sideways, with the move on the board filled in. Use the red fill for the Engine's
move and ink for the rest. While a move is still to find, the Game row ends in a gap ("11. ?").
Under the rows, one large line says how it stands, then one paragraph says why.

### Desktop (from 821 px wide)

![The board frame on desktop: the board on the left, the panel on the right with its tabs, its content and the Ask box docked at its foot](images/frame-desktop.png)

- The board column is sticky: it stays put while the panel scrolls.
- The panel is as tall as the board column (the viewport less the header) and scrolls inside
  itself. The page itself doesn't scroll on a board screen at 1280 by 800.
- The thumb bar is docked at the foot of the panel. When the step buttons crowd the draft,
  keep the Ask box and its button together on their own row.
- The move list is in the panel, not under it: a "Moves" tab, or a section at the top of the panel
  on screens that have no tabs.

### Phone (up to 820 px wide)

| The Board on a 375 px phone | After asking why |
| --- | --- |
| ‹ Menu · Board, White to move · Show threat · ⋯ | Same line |
| Winning Chances | Winning Chances |
| Playable board | Same size, still playable |
| Lines · Moves · Coach | The Coach tab |
| Scroll through the Engine's lines | Scroll through the answer |
| ◀ Ask box ▶ | ◀ Ask box ▶ |

- The board stays at the top. Only the panel below it scrolls; swiping it never resizes
  the board or intercepts a move. Turn the phone sideways and the panel sits beside the board.
  Use `dvh` for the page height and the smaller visual viewport when the keyboard opens.
- A Why Question or Read all uses the panel for the conversation. Done returns to the previous
  view. On the Board, use the Coach tab instead. Automatic feedback must not hide choices.
- The board runs edge to edge, as wide as the screen; on a short screen (Safari's 393 by 659) it
  gives up a little so the panel keeps its tabs and first row. The Winning Chances bar lies flat
  above it as a thin band, its two numbers small inside it.
- The header line is the only one: the app's own header leaves the board screens. The way back is on
  the left, the name in the middle with its context under it, and **⋯** on the right, with Flip
  board, the screen's other actions, Main menu, Board, Player Profile and Settings. The app says
  there whether the desktop is connected, and shows a dot on the line when it isn't. A long Lesson
  name is cut short. Every tool is at least 44 px square.
- **Design for Safari with its bars showing** (390 by 664), not the bare screen: the board, the
  first lines about it and the foot fit without scrolling. Check it in WebKit.
- **Ask why** opens the question over the panel, with the move it asks about at the top and the
  answer above the Ask box. Its ✕ or Escape brings the panel back. The board doesn't move.
- On the Board the thumb bar sits at the bottom of the screen: ◀ Ask box ▶, above the keyboard while typing,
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

- Use the arrows or move list to step through the game. On the Scoresheet, moving a
  piece always starts or continues a **variation**, even for the move played in the game.
  Show where it branches. **‹ Review** restores the position the Player left. Other boards
  can still step through the game by playing the next recorded move.
- The browser's Engine grades variation moves on screen, as it does in play (ADR 0007). A Why
  Question about a variation sends only the moves; the desktop's Engine works out the Coach's facts,
  as for every Coach call. While the desktop can't be reached, the Ask box says so instead of
  taking the question.
- Keep the recorded game intact. Playing a new move after stepping back within a variation
  replaces the later moves of that variation. Hide the shortcut to swap replies once a longer
  continuation would be lost.
- Tapping a choice in **Compare moves** or an Engine line on the Board lets the Player try it. An overview link jumps to the move in the recorded game.
- Where moving is not allowed (the Engine is to move, a Lesson decision is waiting for the Lesson's
  answer only, a Puzzle before it is solved), a refused move says why in one line beside the board
  ("It's the Engine's move"). It never fails silently.
- Give every board a Flip board control. Make the Player's side clear even after a flip.

## Collapsing and density

Keep the board, immediate choices and navigation in reach. In the standard frame use the
defaults below. In the Scoresheet give the selected move and its alternatives room to compare.

| Element | Default | Why |
| --- | --- | --- |
| Review overview | In **Game summary**, with the key moments. It opens by itself at the game's first position | One moment at a time, the whole game one tap away |
| Key moment | The open one explained, with one number for each move: the Winning Chances it leaves; in the summary one line each: move, Move Grade, what changed ("49% → 42%") | One moment at a time, and no two numbers for one position |
| Better moves | The best one as a move button; the others behind **Compare moves**, closed on every screen until the Player opens it, then open for the rest of the visit | The fix, then the choices |
| One thing more at a key moment | At most one line under the better move (ADR 0030) | Why it failed and what was better come first |
| Questions for the Player's own key moment | Behind "Questions to ask about this move" | A prompt, not a form |
| Evaluations (+0.65) | Show beside Board lines. In Compare moves, choose Pawns | Keep Winning Chances first |
| Engine lines | Show the top line on the Board and the others behind More lines | Keep the first move in sight |
| Winning Chances over the game | A line beside the moves on desktop, dots in the move strip on a phone | One list for the moves and what they cost |
| Earlier Coach messages | The latest answer shown; earlier ones behind "Earlier" | The log grows with every move |
| "How moves are written" | A help link next to the first notation the Player meets, not at the foot of the page | Help where it's needed |

Use a native `<details>` or a button with `aria-expanded`. Give each disclosure a short summary.
Keep the open move description local to the visit. Save lasting preferences such as **Advanced**
in Settings in `localStorage`. Read them synchronously before first paint and handle blocked storage
so the screen still works. (The offline store in `lib/storage.ts` is asynchronous and holds the pairing token and
games, ADR 0003; it is the wrong place for this.)

## Numbers and words

- **Name the side.** On the Scoresheet, the graph and comparisons follow the Player's side even
  after a flip. The Board's Engine lines show White's Winning Chances.
- **One sign convention.** In **Compare moves**, **Win %** names the reviewed side. **Pawns**
  uses White's point of view, even with Black at the bottom. A plus sign favours White on every
  screen (`packages/shared/src/winning-chances.ts`).
- **Winning Chances are the Player's level's** (ADR 0033): what players of about their rating score
  from there. Say so where numbers are compared, once: under **Compare moves**, and at the foot of the
  Board's lines. A mate stays a mate.
- **A label never repeats inside its value.** "Black's winning chances: 68%" is a label and a value;
  inside a sentence it is "68%". This holds for the Coach's text too: what the Coach brief gives the
  Coach is a value, not a label.
- **One number for each move.** In an open moment the move played and the best move each have their own
  Winning Chances, once. The best move's number is what the position was worth, so no "before" stands
  beside it. A summary row, with no best move in it, keeps both ("49% → 42%").
- **One explanation at a time.** The app's own reason is there at once. The Coach's words take its
  place, and the place of what the app says about the better move (ADR 0021).
- **Say the move a question is about.** The Ask box's placeholder names it: "Ask why about 11.
  Bxf7+". On the Player's own Mistake or Blunder in a Review it starts their sentence instead, "I
  played 11. Bxf7+ because…" ("I played it because…" on a phone, under the move's name), and so it
  does under "What was your idea with Bxf7+?" when a second chance is over: what they
  were thinking is the one thing only they can tell the Coach. Any other question still works,
  nothing waits for an answer, and once they have asked about the move the plain placeholder is back.
- **No internal names on screen.** No Puzzle ids, no "level 1", no model names where a plain word
  will do.
- **Notation with help.** A beginner meets notation with a help link beside it the first time; moves
  in Coach text are buttons that show the move on the board.

## Arrows and marks

One colour, one meaning, on every board. At most two arrows show by default; the rest come on when
the Player asks (Threat, a hovered Engine line, a Why Question).

| Colour | Means | Where |
| --- | --- | --- |
| Navy | Played move | Review, Engine Game, Lesson feedback |
| Orange | Engine's best move or the move revealed by Show the move | Review, Board, Engine Game, Lesson Hints subject to ADR 0012 |
| Blue | Alternative | Review, Board |
| Crimson, solid | A move that went wrong | Review, Lesson feedback, Why Questions |
| Crimson, dashed | Opponent's threat or the reply that punishes a Blunder | Show threat, the Blunder pause |
| Green | Opponent's reply | Review line, Lesson feedback, Why Questions |

- Keep each arrow's accessible name and the **Arrow colours** list. Show the legend below the
  board in the standard frame. On the Scoresheet, label the moves **Played** and **Best** and
  keep the list available to screen readers.
- Draw the played arrow last. If the recorded move was also the Engine's first choice, use one
  best arrow and identify both roles. A Move Grade is independent of arrow colour.
- Use an open arrowhead for the played move. Give the solid best arrow an ink outline so its
  shaft and tip remain visible on dark squares. Mark the last move with two opposite corners
  on each square, leaving the rank and file clear.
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
  Home End step moves, including in a game in progress. Tabs keep their own keys.
  F flips the board while a square or the Flip board button has focus. Enter in the Ask box sends.
- **Touch**: every target is at least 44 by 44 px; nothing depends on hover.

## Waiting and feedback

- The Coach's status says what it is doing ("The Coach is reading the Engine's lines…") whenever a
  job runs. "Coach ready" shows only when nothing runs.
- An answer appears where the Player is looking: above the Ask box, next to the board, never further
  down the page.
- Long jobs (a Review) show what is ready as soon as it is ready: the first key moment before the
  last.

## Navigation and the main menu

- Lead with one position to play: the unfinished Engine Game, a second chance that is due, or the
  next Lesson. The diagram links to where play resumes. Once the card shows a Lesson or a game it stays that way while
  the menu is open: nothing changes under a finger about to press.
- Under it, one ruled row for each thing to do: **Second chances**, **Lessons**, **Puzzles**, **Play a
  game** and **Your games**. Never a row that only opens another list. Each says in one line what is
  waiting there (how many positions today, the next Lesson's name), and doesn't repeat the card above: while
  the card shows a second chance it carries the day's count ("1 of 2 today"), and that row is left out.
  The card and the rows fit the first screen of a phone in Safari, down to 320 × 568.
- Follow them with **Import your games** and a sample for a new Player. Once the Player has their own
  games, **Latest game** takes that place and the sample goes. **Import more** stands beside **Your
  games** until an account is linked: then games arrive by themselves.
- Games that arrive from the linked account take Latest game's place as "3 new games": the newest
  three, each with the result and how many moments are worth another try. Never mention the fetching,
  or a site that didn't answer: only what the Player asked for can fail in front of them.
- On desktop put the import forms beside the game list. On phones put them below the list,
  or first when opening **Import more**. Show the date and opening under the opponent's name.
- The standard header links to Board, Player Profile and Settings. On a desktop it also names the
  same five places as the main menu, with a line under the current one. The Scoresheet
  has the same header, and puts the game's name over its moves. **Review options** holds the
  summary and Switch sides on both layouts, plus Flip board, Show threat, Lessons,
  Board, Settings, Player Profile and Main menu on a phone.

- **Lists are ruled, not boxed.** A 2 px ink rule under a section's heading, hairlines between its
  rows, no cards around them. Small capitals in `--mono` name a group.

## Screen recipes

### First run

Ask where the Player plays before anything else: their own games are the best thing the app has to
show. The username gives the rating, and the rating gives the level, so a Player with an account
answers one question. **I don’t play online** leads to the levels, with the first Lesson and both ways
to start under them. A desktop with no phone paired asks for the phone
last, and says there what came of the username. Both buttons of a question stay in the first screen
of a phone in Safari, down to 320 × 568.

### Review

#### Scoresheet

Use the Doop sketches for [desktop](https://doop.design/c/vDAxpNHVfJ?frame=2y-gQjhUEm) and
[phone](https://doop.design/c/vDAxpNHVfJ?frame=ntHQFdl-mj). The game list, Latest game, the
sample and the finished Engine Game link to it: `#/review/<gameId>`, the one screen for a game
before, during and after its Review. Once grading and the Coach's explanations are ready, open the
first key moment. With no moments, start at the game's initial position, on its summary.

- **Before the Review.** The same board, moves and controls, without grades. The board opens on the
  game's last position, which says which game this is. The card that starts the
  Review stands where the explanation will be, on a phone under the board, in the first screen. While the Review is made, that
  card says how far it is and streams what the Coach writes.
- **Game summary.** The Coach's overview, then the key moments as one-line rows, the
  hardest move the Player got right where there is one, then **Switch sides**. A phone adds every move of the game. It shows at the game's first position, and from
  **Review options** at any move, over the same board; picking a move goes there. Name it
  **Summary and all moves** on a phone.
- **Switch sides.** The opponent's reply to the key moment being read, answered on a board of its own.

- **Desktop.** Put the moves and a vertical graph of Winning Chances on the left, the board
  between the players' names in the centre, and the explanation and **Compare moves** on the
  right. Scroll the list and details independently. Keep playback, **Before** and **After**
  below the board and the Ask box below the explanation. The selected row and graph dot show
  the move and its result even when the board shows the position before the move.
- **Phone.** Put the move strip and **Played** and **Best** choices below the board. Tapping a
  key moment or its dot shows the decision before that move. Tapping another move in the strip
  shows its result. Label the selected move [**Before**](https://doop.design/c/vDAxpNHVfJ?frame=xyioIOoHw1)
  or [**After**](https://doop.design/c/vDAxpNHVfJ?frame=AEzGPaVviv). Name the side for both
  percentages. Keep **Ask why**, the moment controls and **Try a move** at the foot.
- **Reading.** Make the entire description a single button, including the words and chevron.
  Open **Move details** with the same position and orientation. Keep all 64 squares visible
  and playable while the text scrolls. Place the board beside the text in landscape. Keep
  **Done** at the top and **Ask why** and the move to try at the foot. Closing the question
  returns to the explanation. **Done** returns focus to the description. On a short phone
  [place both comparison buttons on one row](https://doop.design/c/vDAxpNHVfJ?frame=sEkJA7j-Mu)
  and let the entire row scroll into view when space is tight.
- **Trying a move.** Start from the [position in view](https://doop.design/c/vDAxpNHVfJ?frame=pOMJXog98I)
  with no answers marked. [Auto reply](https://doop.design/c/vDAxpNHVfJ?frame=hoNbab0bEL)
  plays the other colour once per turn, using an exact saved reply or one browser search.
  Keep the switch in reach to play both sides. Remember that choice on the device.
  Pause for questions, navigation and step backs. **Retry** takes back the decision and
  its automatic reply together. Let the Player tap moves in [**Game** and **Yours**](https://doop.design/c/vDAxpNHVfJ?frame=GPCP6YlUUv)
  to compare boards while preserving their line. The grade belongs to their decision and any
  Winning Chances or mate distance to the position on screen.
- **Replaying a check.** In manual play on the exact game line, keep the
  [answer hidden until the Player asks for it](https://doop.design/c/vDAxpNHVfJ?frame=wbxJA1b63D).
  Before prompting a recapture, check what happens next. A forced mate takes priority.
  A choice from the Game row never replaces the Player's line.
- **Leaving to practise.** Keep **‹ Review** visible through long lists and restore the board, side and draft.
- **Exploring.** A move in the comparison starts a variation from before the selected move.
  Show a possible continuation for each choice.
  [Keep the first different move in view](https://doop.design/c/vDAxpNHVfJ?frame=XywU7oehp_)
  as a variation grows. Keep each draft Why Question with the exact position and line.

#### Going away and coming back

Use [**‹ Review** in the upper left](https://doop.design/c/vDAxpNHVfJ?frame=Tb8nUQ6OCk) across
comparisons, the Player's own line, exercises and the screens opened from the Review. Give the
button the accessible name **Back to Review**. Browser Back also returns to the game, one step for
each thing opened. Keep unsent questions with their positions. Choosing a different move changes the
position to return to. Respect [installed phone safe areas](https://doop.design/c/vDAxpNHVfJ?frame=JNNSBpPn25)
on every edge. Keep the status bar background opaque and subtract the keyboard overlap only once.

### Second chances

- The board and the prompt: whose move it is, against whom, and "Find a better move". Never say
  what was played or how much it cost before the Player has answered.
- Between the board and the prompt, the **Game** row up to the gap. After a miss, the **Yours** row
  replaces it with the reply that punishes the move, and **Try again** is the main button. Once
  found, **Game** and **Best** stand under each other.
- On a phone the reason comes before these rows once the Player has answered, and why their own move
  works before anything else: the first reason is read without scrolling at 390x664 and 320x568.
- The board keeps its size through all of it. The answer appears only when found or asked for with **Show me**.
- Before a game's Review, say how the game went in large type, and offer its positions first, in
  the bar above **Start the Review**, which stays at the bottom edge. Until the last
  one is done, nothing links to the Review: it would give the others away.
- Once the game has its Review, end with what the Coach wrote about the move, not a second explanation.
- Say on the main menu how many positions are waiting today. When none are, say when the next one comes back. No streaks, points or reminders.
  Then list where to go next in ruled rows, as the main menu does.
- Say how it works on the first five positions, then stop. After that the screen has the question, the board and what the Player did.

### Lesson

- The list of Lessons: on a phone one line each, the name and how far the Player got. The goals
  show from 700 px, and whole on the Lesson's own page. Never write "Not started" on every row.
- Panel: the part's title and key idea, the decision prompt, then the feedback for the last move:
  what the Player played, and what the Coach says about it right under that, on a desktop too.
  Continue or Try another move stand at the foot.
- The board takes the Lesson's moves only while a decision waits; arrows and highlights follow
  `lessonArrows` and `lessonHighlights` in `lib/arrows.ts` (ADR 0012).
- After a decision's feedback, the board scrolls nowhere: Continue keeps the board where it was.
- At the end, "What you learned", with **Next Lesson** in the bar at the foot and the final position
  free to explore.

### Engine Game

- Before a game, the colours are ruled rows and the strengths one ruled scale with the chosen one
  inked in. Everything, **Start the Engine Game** included, fits a 390 by 664 phone without
  scrolling. Where it can't, the button stays at the bottom edge.
- On a phone, the header line says which side the Player has and the Engine's strength. At the
  current position Hint stands between the step buttons until a take-back choice is needed, and the
  Live Coaching switch beside whose move it is. The moves are one line that slides sideways, as under
  a Review's board, with the newest in view. The board keeps its size when a Hint comes.
- While the game is on there is no Winning Chances bar and no Move Grade (ADR 0032).
- The header holds Flip board and the "⋯ Game" menu (Offer a draw, Resign, New
  game), which opens downwards. Hint stands between the step buttons. The step buttons in the thumb bar, during play and after.
- The Blunder pause asks **Take the move back, or carry on?** in large type, with the punishing move
  drawn on the board and the Coach's reason whole under it on a phone. Its answers take the
  step buttons' row until the Player chooses.
- The pause says what the move allows, never what was better: **Take the move back** is a second try,
  not a copy. **Show me** names and draws the better move; **Carry on** names it as the game goes on.
- During play the step buttons and arrow keys show earlier positions while the game waits at its
  latest. A bar at the top of the panel says "Looking at 8. Bb3", where there is room what the
  Engine played meanwhile, and offers Back to the game; the board stays put when the Engine moves.
  Hint goes until the Player is back.
- A move on an earlier position starts the Player's own line. It shows no Move Grades and no Winning
  Chances until the Player presses Analyze in the same bar, which grades it, draws the Engine's best
  move and asks the Coach once.
- The finished game's card: the result, one line ("12 moves · 1 Mistake, 1 Inaccuracy"), then
  Review this game and New game, all in the first screen of a 390 by 664 phone. Try your worst
  moment leads, in the bar at the bottom, while there is one the Player wasn't told about. Nothing
  the Coach said during play stays.

### Board

- Panel tabs: **Lines** (the top Engine line, then "More lines"), **Moves** (with variations), **Coach**.
- Engine lines are buttons; a hover or tap previews the line on the board.

### Puzzle

- After a wrong move, say why it fails under "is not the move", in view without scrolling, and leave
  it there while the Player tries again. Never name the Puzzle's move or what it wins.
- The Puzzle's Theme in the header line, a Hint before "Show the solution", and the solved position
  free to explore.

## Without a mouse, without seeing the board, with large text

- **The keyboard keeps its place.** A screen opens with the focus on its name. When a button goes
  away or is switched off once it is pressed (Start, Try a move, the last key moment), the focus goes to
  the board or to the next button, never back to the top of the page. `lib/screen-focus.ts` does the
  first for every screen and the second for the Review; other board screens place the focus themselves.
- **The board speaks for itself.** `Board.svelte` says each move in words as the position changes,
  whoever made it, and holds a list of where the pieces stand. A screen doesn't repeat the move.
- **Words that arrive are announced from a region that was already there.** Put `aria-live` or
  `role="status"` on the part of the screen that stays and change the words inside it. Most screen
  readers miss a region that arrives together with its words.
- **Never colour alone.** A Move Grade has its symbol and word, an arrow its shape and label, the
  connection mark its ring when the desktop is off.
- **Large text needs room.** On a phone with text at 140% or more, and in a small window zoomed in to
  400%, a board screen scrolls as a page (`html.page-scrolls`, `lib/large-text.ts`): the board first,
  then the words whole. Buttons at the foot wrap onto a second row before one runs into the next. A
  height that holds words is a `min-height`, so the words can grow.

## Tokens

The existing tokens in `packages/web/src/app.css` stay: `--bg`, `--panel`, `--text`, `--muted`,
`--line`, `--accent`, `--danger`, with their dark-mode values, `--board-max` and `--screen-max`. New
work adds tokens there instead of literal colours:

- Use Inter for text and IBM Plex Mono (`--mono`) for compact labels. Use `--primary` for the
  main action, `--played-ink` for the played move and `--accent` for the Engine's first choice.
  The board uses grey squares and the same pieces in diagrams and playable positions.
- `lib/arrows.ts` maps the Coach's brushes to meanings. `ARROW_LOOK` applies `--arrow-played`,
  `--arrow-best`, `--arrow-alt`, `--arrow-threat` and `--arrow-reply` from the arrow table.
- `--app-head` (the header's height) and `--board-cap` (the largest board), from which the frame
  sizes the board to fit one screen on desktop.
- `--tap: 44px`, the smallest touch target.
- `--coord-size: 11px` for the coordinates, whose colours keep 4.5:1 on their square.

## Checking a screen against these guidelines

A PR that changes what a Player sees checks these, at 1280 by 800, 390 by 844 and 390 by 664, in its evidence:

- [ ] The board is fully visible in the first screen and stays visible while the Player reads the
      panel, opens a section or types a question.
- [ ] The Ask box, where offered, is visible without scrolling the page. On the phone Scoresheet
      the docked Ask button opens and focuses the box in one tap.
- [ ] On the phone Scoresheet tap the description, scroll the details and play a move.
      **‹ Review** returns to the same details. **Done** restores the board size.
- [ ] A legal move on a board for exploring a position steps the recorded line or plays as a
      variation. The board explains a refusal.
- [ ] Check for duplicate numbers, moves and labels. When a move identifies a row, a decision
      and a playable choice, check that they agree. The text explains the consequence.
- [ ] Arrows follow the table and have accessible names. Check the visible legend or move labels
      and that the played arrow is on top.
- [ ] One primary button per view; destructive actions are behind a menu and a confirmation.
- [ ] Every collapsed section shows a heading and a one-line summary.
- [ ] Touch targets are at least 44 px on a phone.
- [ ] With the keyboard alone, every step can be reached and pressing a button never sends the focus
      back to the top of the page. New words are in a region that was there before them.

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
