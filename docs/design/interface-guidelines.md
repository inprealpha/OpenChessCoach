# OpenChessCoach interface guidelines

Read this before you change anything a Player sees. It holds the choices that the code doesn't explain.
What a screen does today is in the app, its styles and the journeys in `e2e/journeys/`. When a choice here
changes, change this page in the same PR. Words follow `CONTEXT.md`.

## Five principles

1. **The board is the screen.** It is the largest thing there. It never scrolls away while the Player
   reads about it, asks about it or chooses a move.
2. **Every board can be explored.** The Player can try their own idea and get back in one step.
3. **What the Player needs next is within reach.** The step buttons, the moves and the way to ask the
   Coach stand beside the board, or under the thumb on a phone.
4. **One idea once.** Each fact has one place on a screen. Detail is one tap away.
5. **The same thing looks the same everywhere.** One arrow colour has one meaning, and one button style
   has one kind of action.

## The board frame

The Board, Engine Games, Lessons, Puzzles and Second chances share one frame:

- **Header line** (`Mast.svelte`): the way back, the screen's name, and what the screen offers.
- **Board**, with the Winning Chances bar where the screen shows one. On a desktop it has one size and one
  place on every screen, and one bar under it (`BoardBar.svelte`): its tools, the step buttons, and what the
  arrows' colours mean.
- **Panel**: the words, the moves and the Coach. It scrolls inside itself, so the page doesn't.
- **Foot**: what to do now. On a phone the step buttons stand here too.

What opens on a desktop, such as the choice of Puzzles, lies over the board and doesn't move it. Nothing
stands between the board and the panel. A Review has its own layout, below.

On a phone, design for Safari with its bars showing (390 by 664), not for the bare screen. The board
keeps its size while the panel scrolls, a Hint arrives or the Player types. A choice the Player must make
now stands in the first screen with its reason.

**Rows of moves** (`MoveRow.svelte`): **Game** (only what was really played), **Yours**, **Mistake** or
**Blunder**, and **Best**, one line each. While a move is still to find, the Game row ends in a gap ("11. ?").

## Exploring a position

- A Lesson in progress is the exception to principle 2. No free board, Move Grade or arrow may show a move
  the Lesson will still ask for.
- The recorded game never changes. A move beside it starts a **variation**, and one press leads back to
  the position the Player left.
- Where a move isn't allowed, one line beside the board says why ("It's the Engine's move").
- Every board can be flipped, and still shows which side is the Player's.

## Collapsing and density

- What stands open is what the Player needs for this decision. The rest is behind a `<details>` or a
  button that says in a few words what is inside.
- A key moment says why the move failed and what was better. At most one line more stands under it.
  Other good moves wait behind **Compare moves**.
- One key moment shows at a time. The others are one line each, in the game's summary.
- Of the Coach's messages the latest shows, and the earlier ones are one tap away.
- A lasting choice, such as an open section, is kept in `localStorage` and read before the first paint.

## Numbers and words

- **Say whose number it is.** In a Review it is the side the Review follows, also on a flipped board. On
  the Board's lines it is White.
- **One number for each move**: the Winning Chances it leaves. They are for players of the Player's level,
  and the screen says so once where numbers are compared.
- **Pawns** (+0.65) are for who asks for them. A plus always favours White.
- **One explanation at a time.** The app's own reason is there at once, and the Coach's words take its
  place.
- **The Ask box names the move it asks about.** On the Player's own mistake it starts their sentence: "I
  played 11. Bxf7+ because…". What they were thinking is the one thing only they can tell the Coach.
- **No internal names**: no Puzzle ids, no levels by number, no model names.
- **A beginner gets help with notation** where they first meet it. A move in the Coach's text is a button
  that shows it on the board.

## Arrows and marks

At most two arrows show by themselves, or three to judge. The rest come when the Player asks.

| Colour | Means |
| --- | --- |
| Navy | The move played, or one to judge |
| Green | The Engine's best move, or one the Player asked to see |
| Blue | Another good move, or an attack |
| Crimson | A move that went wrong, or the Player says it does |
| Crimson, dashed | What the opponent threatens |
| Orange | The opponent's reply |

- The played arrow is drawn last, on top. When it was also the best move, one arrow says both.
- An arrow's colour never says the Move Grade. The grade has its own mark on the square.
- Each arrow has a name for screen readers, and a legend or a labelled move beside the board.

## Controls

- **One main action on a screen**, as a filled button. Everything else is `secondary`.
- **What can't be undone is behind a menu and a question**: Resign, New game, Offer a draw.
- **A disabled button says why**, beside it and in its title.
- **A tool that stays on says so** on every screen it follows the Player to.
- **Nothing depends on hover**, and every target is at least 44 by 44 px.
- **The board is one Tab stop.** Inside it the arrow keys move over the squares. Outside it they step
  through the game.

## Waiting and feedback

- While the Coach works, its status says what it is doing.
- An answer appears where the Player is looking, never further down the page.
- A long job shows each part as soon as it is ready.
- Only what the Player asked for can fail in front of them. The app never reports trouble with something
  it started by itself.

## Navigation and the main menu

- The menu leads with one position to play. Once it shows, it stays: nothing changes under a finger about
  to press.
- Under it stands one row for each thing to do, with what is waiting there. No row only opens another list.
- The card and the rows fit the first screen of a small phone (320 by 568).
- What opens in place has a small arrow after its words, turned over while it is open (`summary` in `app.css`).
- Lists are ruled, not boxed: a thick line under the heading, thin lines between the rows, no cards.
- No streaks, points or reminders.

## Screen recipes

**First run.** Ask first where the Player plays: their own games are the best thing the app has to show,
and their username also gives the level. The phone comes last.

**Review.** On a desktop the moves and the graph stand on the left, the board in the middle and the
explanation on the right. On a phone the moves and the explanation stand under the board, and the whole
explanation is one button that opens the details with the board still in play. A Review opens at the key moment
that cost the most. A key moment shows the
position before the move, because that is where the Player decides. **‹ Review** brings the Player back
from everything opened there, to the same position with an unsent question kept.

**Second chances.** Never say what was played or what it cost before the Player has answered. The better
move shows only when it is found or asked for. After a miss, the screen shows the reply that punishes
the move, not the answer. Before a game's Review its positions come first, and nothing links to the
Review until they are done, because it would give them away.

**Lesson.** It opens with what it is about, on a desktop beside the position it starts from. Then the decision, then what the Player played and what there is to say about it. The board stays
where it is from one decision to the next.

**Engine Game.** During play there are no Winning Chances and no Move Grades. A Blunder that gives
something away stops it and shows what it allows. What was better shows only when asked for:
taking the move back is a second try, not a copy. Looking back at earlier moves never changes the game. The finished game
leads with the Player's worst moment.

**Board.** The Engine's best line first, the others one tap away. A line is a button that plays on the board.

**Puzzle.** After a wrong move, say why it fails and leave that there for the next try. Never name the
Puzzle's move or what it wins. A Hint comes before the solution.

## Without a mouse, without seeing the board, with large text

- A screen opens with the focus on its name. When a button goes away once it is pressed, the focus goes to
  the board or the next button, never to the top of the page (`lib/screen-focus.ts`).
- `Board.svelte` says each move in words. A screen doesn't say it again.
- New words appear inside a region that was there before them (`aria-live` or `role="status"`). Most
  screen readers miss a region that arrives together with its words.
- Colour is never the only sign.
- With large text a board screen scrolls as one page (`lib/large-text.ts`). A height that holds words is a
  `min-height`, so the words can grow.

## Tokens

Colours, type and corners are tokens in `packages/web/src/app.css`. New work adds a token there, a
colour with its dark value. IBM Plex Mono (`--mono`) is for small labels. A screen without a board is a `.page`.

## Checking a screen against these guidelines

A PR that changes what a Player sees checks these at 1280 by 800, 390 by 844 and 390 by 664:

- [ ] The board is whole in the first screen and stays in view while the Player reads, opens a section or types.
- [ ] The way to ask the Coach, where there is one, is in view without scrolling.
- [ ] The Player can try a move and get back in one step. A refused move says why.
- [ ] No number, move or label shows twice without a reason, and those that belong together agree.
- [ ] Arrows follow the table, have names, and the played one is on top.
- [ ] One main button. What can't be undone is behind a menu and a question.
- [ ] Every closed section says what is inside.
- [ ] Every target is at least 44 px on a phone.
- [ ] The keyboard alone reaches every step, and no press sends the focus to the top of the page.
- [ ] New words appear in a region that was there before them.
