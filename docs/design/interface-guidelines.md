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

The Board, Engine Game, Lesson, Puzzle and Review notes use the frame below. The
[Scoresheet](#scoresheet) puts moves and explanations on opposite sides of the board on
desktop. On a phone it keeps the board playable above the expanded description.

| Slot | What goes in it | Always visible |
| --- | --- | --- |
| **Header line** | What this is, in words: "Review · You had Black · Lost 1-0", "Lesson · Forks · 2 of 5"; at its end the board's tools: Flip board and the screen's one or two others (Show threat, Hint, the "⋯ Game" menu, Next Puzzle) | Yes |
| **Board** | The board, with the Winning Chances bar beside it on desktop and above it on a phone | Yes |
| **Panel** | The screen's content: the Coach, the moves, the key moments, the Lesson text; **Back to the …** at its top while the Player tries their own line | Its top and its thumb bar |
| **Thumb bar** | The panel's foot: ◀ and ▶ either side of the Ask box (⏮ ◀ … ▶ ⏭ on a desktop), the Ask box naming the move it asks about; the step buttons alone where the screen takes no Why Question | Yes, where the screen has steps or a Why Question |

Nothing stands between the board and the panel: the tools sit on the header line, out of the way
of the squares, and the step buttons at the foot of the screen, where a thumb rests (the "Thumb
bar" layout the owner picked from three mockups for 0.5.2).

### Desktop (from 821 px wide)

![The board frame on desktop: the board on the left, the panel on the right with its tabs, its content and the Ask box docked at its foot](images/frame-desktop.png)

- The board column is sticky: it stays put while the panel scrolls.
- The panel is as tall as the board column (the viewport less the header) and scrolls inside
  itself. The page itself doesn't scroll on a board screen at 1280 by 800.
- The thumb bar is docked at the foot of the panel, never after the panel's content.
- The move list is in the panel, not under it: a "Moves" tab, or a section at the top of the panel
  on screens that have no tabs.

### Phone (up to 820 px wide)

| Review on a 375 px phone | After asking why |
| --- | --- |
| Navigation · Review · Show threat · Flip board | Same tools |
| Winning Chances | Winning Chances |
| Playable board | Same size, still playable |
| Moments · Moves · Overview | Coach · Done |
| Scroll through key moments | Scroll through the answer |
| ◀ Ask box ▶ | ◀ Ask box ▶ |

- The board stays at the top. Only the panel below it scrolls; swiping it never resizes
  the board or intercepts a move. Turn the phone sideways and the panel sits beside the board.
  Use `dvh` for the page height and the smaller visual viewport when the keyboard opens.
- A Why Question or Read all uses the panel for the conversation. Done returns to the previous
  view. On the Board, use the Coach tab instead. Automatic feedback must not hide choices.
- The board runs edge to edge, as wide as the screen; on a short screen (Safari's 393 by 659) it
  gives up a little so the panel keeps its tabs and first row. The Winning Chances bar lies flat
  above it as a thin band, its two numbers small inside it.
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
- Tapping a choice in **Compare moves**, a **Better** move in Review notes or an Engine line on
  the Board lets the Player try it. An overview link jumps to the move in the recorded game.
- Where moving is not allowed (the Engine is to move, a Lesson decision is waiting for the Lesson's
  answer only, a Puzzle before it is solved), a refused move says why in one line beside the board
  ("It's the Engine's move"). It never fails silently.
- Give every board a Flip board control. Make the Player's side clear even after a flip.

## Collapsing and density

Keep the board, immediate choices and navigation in reach. In the standard frame use the
defaults below. In the Scoresheet give the selected move and its alternatives room to compare.

| Element | Default | Why |
| --- | --- | --- |
| Review overview | Its own tab in Review notes with a dot until first read, reached from Game summary when available | Keep the game accessible while reading |
| Key moment | The open one expanded; the others one line each: move, Move Grade, what changed ("48% → 35%") | One moment at a time |
| "Better" moves | The best one as a move button; the others behind "More moves" | The fix, not a list |
| Evaluations (+0.65) | Show beside Board lines and at club level in Review notes. In Compare moves, choose Pawns | Keep Winning Chances first |
| Engine lines | Show the top line on the Board and the others behind More lines | Keep the first move in sight |
| Winning Chances graph | Below the board in desktop Review notes, on Moves on a phone | Keep space for the board |
| Earlier Coach messages | The latest answer shown; earlier ones behind "Earlier" | The log grows with every move |
| "How moves are written" | A help link next to the first notation the Player meets, not at the foot of the page | Help where it's needed |

Use a native `<details>` or a button with `aria-expanded`. Give each disclosure a short summary.
Keep the open move description local to the visit. Save lasting preferences such as **Advanced**
in Settings in `localStorage`. Read them synchronously before first paint and handle blocked storage
so the screen still works. (The offline store in `lib/storage.ts` is asynchronous and holds the pairing token and
games, ADR 0003; it is the wrong place for this.)

## Numbers and words

- **Name the side.** On the Scoresheet, the graph and comparisons follow the Player's side even
  after a flip. Review notes show the Player's Winning Chances at each moment. The graph in those
  notes and the Board's Engine lines show White's Winning Chances.
- **One sign convention.** In **Compare moves**, **Win %** names the reviewed side. **Pawns**
  uses White's point of view, even with Black at the bottom. A plus sign favours White on every
  screen (`packages/shared/src/winning-chances.ts`).
- **A label never repeats inside its value.** "Black's winning chances: 68%" is a label and a value;
  inside a sentence it is "68%". This holds for the Coach's text too: what the Coach brief gives the
  Coach is a value, not a label.
- **Explain the change.** Keep the before and after percentages together. Use the paragraph to
  explain the move's consequence. A comparison row gives the result for that particular line.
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
| Navy | Played move | Review, Engine Game, Lesson feedback |
| Orange | Engine's best move or the move revealed by Show the move | Review, Board, Engine Game, Lesson Hints subject to ADR 0012 |
| Blue | Alternative, including the second checked reply | Review, Board |
| Crimson, solid | A move that went wrong | Review, Lesson feedback, Why Questions |
| Crimson, dashed | Opponent's threat or the reply that punishes a Blunder | Show threat, the Blunder pause |
| Green | Opponent's reply | Review line, Lesson feedback, Why Questions |
| Navy, marked as an idea | A capture the Player is considering | Read the reply |

- Keep each arrow's accessible name and the **Arrow colours** list. Show the legend below the
  board in the standard frame. On the Scoresheet, label the moves **Played** and **Best** and
  keep the list available to screen readers. Label the two replies by their source.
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

- Lead with a preview of the unfinished Engine Game or next Lesson. The diagram links to the
  position where play resumes. Keep **Learn**, **Play a game** and **Review your games** together.
  Follow them with **Import your games** and a sample for a new Player. Once the Player has
  their own games, show **Latest game** and keep **Import more** beside **Review your games**.
- On desktop put the import forms beside the game list. On phones put them below the list,
  or first when opening **Import more**. Show the date and opening under the opponent's name.
- The standard header links to Board, Player Profile and Settings. On the Scoresheet, **Games**
  leads back to the list. Desktop adds **Practice** (Learn), **Board** and **Settings**.
  **Review options** holds Player Profile on both layouts, plus Flip board, Board, Settings and
  Main menu on a phone.

## Screen recipes

### First run

After the Player chooses a level, [name the suggested Lesson and show both ways to
start](https://doop.design/c/vDAxpNHVfJ?frame=L2MYQOEV8m). Keep the optional account and
Goals fields below those buttons. Either button saves any entries. On a [narrow phone](https://doop.design/c/vDAxpNHVfJ?frame=ngYYhPkiI1)
let both labels wrap within the same row.

### Review

#### Scoresheet

Use the Doop sketches for [desktop](https://doop.design/c/vDAxpNHVfJ?frame=2y-gQjhUEm) and
[phone](https://doop.design/c/vDAxpNHVfJ?frame=ntHQFdl-mj). The game list, Latest game, the
sample and the finished Engine Game link to `#/review/<gameId>?view=score`. Once grading and
the Coach's explanations are ready, open the first key moment unless the Player chose practice
first. With no moments, start at the game's initial position.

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
  **Review options** → **Test a plan** asks for an idea and a reply before showing feedback.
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
  For a check the Player gave, keep **Test this check** beside the words. An unrelated variation cannot inherit the question.
  A choice from the Game row never replaces the Player's line.
- **Practice.** From [this move](https://doop.design/c/vDAxpNHVfJ?frame=WlUS9770dh)
  offer one way to try a reply. When a [saved question fits the game](https://doop.design/c/vDAxpNHVfJ?frame=_J2vY15yEF),
  name the position and the reason for asking. Let the Player change or skip it.
  A [return in Learn](https://doop.design/c/vDAxpNHVfJ?frame=KOVFtH1owy)
  can instead offer a new, unseen position. Do not record a replay as an unaided answer.
  Keep **‹ Review** visible through long lists and restore the board, side and draft.
- **Exploring.** A move in the comparison starts a variation from before the selected move.
  Show a possible continuation for each choice. Offer a comparison of move orders only when
  the legal moves support it. If the short note explains an exchange, place the question
  beside it. [Report the actual capture](https://doop.design/c/vDAxpNHVfJ?frame=DOZNXHtJHx)
  and make the cost conditional on the possible reply. Label replies from different searches **Review line** and
  **Coach’s check**. Underline the replies that differ. Use a filled highlight for the
  [move on the board](https://doop.design/c/vDAxpNHVfJ?frame=GLukPVdajV).
  [Keep the first different move in view](https://doop.design/c/vDAxpNHVfJ?frame=XywU7oehp_)
  as a variation grows. Keep each draft Why Question with the exact position and line.

#### Review notes

Use **Review options** → **Review notes** or `#/review/<gameId>` for the tabbed layout.
**Full move list** and **Game summary** open Moves and Overview directly when available.
Use [**‹ Review** in the upper left](https://doop.design/c/vDAxpNHVfJ?frame=Tb8nUQ6OCk) across the
summary, move list, notes, comparisons and exercises. Give the button the accessible name
**Back to Review**. Browser Back also returns to the game. Keep unsent questions with their
positions. Choosing a different move changes the position to return to. Respect [installed
phone safe areas](https://doop.design/c/vDAxpNHVfJ?frame=JNNSBpPn25) on every edge. Keep the
status bar background opaque and subtract the keyboard overlap only once.

![Earlier desktop sketches of the tabbed Review and docked Ask box](images/review-desktop.png)

![Earlier phone sketches of Review notes with the board and a variation](images/review-phone.png)

- Header line: opponent, the Player's side, the result, the opening.
- Panel tabs: **Moments** (default), **Moves**, **Overview**. Moments lists the key moments as one-line
  rows. On a phone the open row pairs the played move with a button to try the best move,
  above the explanation. When the panel has room, a score sheet shows the surrounding moves.
  Tap a square in the sheet to see the position after that move. On short screens the two
  comparison rows take priority. Scroll up for the tabs or tap Review in the header.
  The header steps between key moments and opens game details on tap.
  Tap the counter to jump to any key moment. The controls beside Ask step one move.
- On phones, the board caption says whether the position comes before or after the move.
  The move list and the graph follow that position. **Lines** shows the saved Engine choices
  for the side to move, scored from the Player’s side. Tap a line to play its first move.
  Hide saved scores in variations. Offer the next reply only while the moves match a saved
  line and it cannot replace the Player’s continuation. Hide Lines during practice.
- The panel is one card (`.side.panel` in `app.css`): sections inside it are ruled off, not cards
  of their own, and the Coach's name and "Coach ready" show only while it works or can't.
- The graph sits under the board on desktop and on the Moves tab on a phone.
- The board accepts variations. **Back to the game** restores the original position.
- The Ask box is docked at the panel's foot and asks about the move on the board.

### Read the reply

- A paired browser can practise this question on its own. Keep Learn and Record in the top
  row. The title opens the app menu with connection, Board, Player Profile and Settings.
- Before an answer, use one indigo arrow with the capture to consider as its legend.
  Withhold legal destinations and the checkmate sign. A proposed escape can name an
  occupied square. Test it against the position and explain it without playing it.
- Keep both sides of the comparison on one board. Open the question for more detail.
  In a short window let the diagram shrink a little and scroll the note by itself.
  After commitment, allow free play and a return to the exact step on each line.
- The record is optional. Keep the prediction, demonstration and help distinct.
  Ask again before erasing. Never show the pending result in the record.

### Lesson

- Panel: the part's title and key idea, the decision prompt, then the feedback for the last move,
  with Continue or Try another move as the first thing under it.
- The board takes the Lesson's moves only while a decision waits; arrows and highlights follow
  `lessonArrows` and `lessonHighlights` in `lib/arrows.ts` (ADR 0012).
- After a decision's feedback, the board scrolls nowhere: Continue keeps the board where it was.
- At the end, "What you learned" and the next Lesson, with the final position free to explore.

### Opening switch

- Keep the [phone](https://doop.design/c/uIgeunDWVl?frame=bGWP-LhuPt) and
  [desktop](https://doop.design/c/uIgeunDWVl?frame=Y8Z_67BT3u) exercise in the Scoresheet.
  Use the shared Ivory pieces, board, type and dark appearance. A green arrow marks a
  reply. The orange underline and pressed state mark the selected moves. Size the board
  from the space inside the phone’s safe edges.
- From **Review → Practice**, keep **‹ Review** at the upper left through the opening list,
  game picker and practice board. It returns to the same position, orientation and unsent
  question. Put the local return beside Reset or Refresh. On a direct visit use the
  upper-left button for Learn or the previous step.
- From **Learn**, offer a pair to try immediately. Check the desktop for matches only when
  the Player chooses **Use my games**. For a single game, ask which side they played.
  Keep the actual move order and reply in each game row. **Compare** asks about the move
  from the recommendation after the reply on the board. Wait for the Player to try a
  move before showing its consequence. **Games** checks the games again. Hide personal
  moves if the desktop disconnects.
- Keep one board in view, initially with the Player’s side at the bottom. The title menu
  shows the current orientation and **Flip board**. Flipping with the button or **F**
  keeps the position and shows the new bottom side beside the moves. Keep that view
  until the Player flips back or leaves the pair. Coordinates stay at 11 px on phones.
- Put the explanation below the board on a phone in portrait and beside it on a wide screen.
  Let the text scroll independently of the board and the two rows of moves.
- The upper row changes the opponent’s reply. The lower row tries the Player’s move, which
  they can also play on the board. Switching replies keeps that move when legal and drops
  the continuation. If the move becomes illegal, stop before it and explain why.
- Show one reason the position changed. A reply arrow marks a playable move. A line ending
  at a blocking piece shows where the path stops. Let the Player expand the reason, follow
  an example or play either side. **Undo** takes back one move. **Reset** restores the
  starting position. Practice works offline and needs no Ask box or Move Grades.

### Engine Game

- On a phone, show the Player's side and Engine strength alongside the turn. At the current
  position put Live Coaching between the step buttons until a take-back choice is needed.
- The header holds Hint, Show threat, Flip board and the "⋯ Game" menu (Offer a draw, Resign, New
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

A PR that changes what a Player sees checks these, at 1280 by 800 and 390 by 844, in its evidence:

- [ ] The board is fully visible in the first screen and stays visible while the Player reads the
      panel, opens a section or types a question.
- [ ] The Ask box, where offered, is visible without scrolling the page. On the phone Scoresheet
      the docked Ask button opens and focuses the box in one tap.
- [ ] On the phone Scoresheet tap the description, scroll the details and play a move.
      **Back to game** returns to the same details. **Done** restores the board size.
      See the [Scoresheet checks](../../.claude/skills/verify/features/scoresheet.md).
- [ ] A legal move on a board for exploring a position steps the recorded line or plays as a
      variation. The board explains a refusal.
- [ ] Check for duplicate numbers, moves and labels. When a move identifies a row, a decision
      and a playable choice, check that they agree. The text explains the consequence.
- [ ] Arrows follow the table and have accessible names. Check the visible legend or move labels
      and that the played arrow is on top.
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
