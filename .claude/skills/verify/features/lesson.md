# Lesson

A course from first moves to the end of intermediate level in four tracks: Themes, Endgames,
Openings and How to think during a game, each at Beginner and Intermediate level (ADR 0012). Every
position comes from open data (ADR 0005, ADR 0008): Lichess's puzzles, games and chess-openings
(CC0), or a Wikibooks or Wikipedia page. Text is written for OpenChessCoach; a text kept from
Wikibooks or Wikipedia carries its CC BY-SA credit on screen. Openings add Lichess statistics for
what players at the Player's level choose. At each decision the Player picks a move; the desktop's
Engine grades it, so the Move Grade matches the facts the Coach is given (ADR 0007), and the Coach
explains. Nothing is locked: the app only says which Lesson to do next.

**Reached from:** Main menu → `Lessons` (`#/lessons`, with "Next: <name>"), then a Lesson (`#/lesson/<id>`). `data/lessons/index.json` lists every Lesson in the
course order with its `track`, `level`, `goal` and `priorKnowledge`; `data-prep/course.ts` sets
the order. `#/lessons?track=<track>` opens the catalogue at a track. Play it out:
`#/play-out/<id>` for Lessons with a play-out (the endgames).

## Sub-features

- The catalogue (`#/lessons`), top to bottom:
  - The region `Your next Lesson`: the Lesson's name (a heading), "<Track> · <Level>", its goal, one
    line on why ("Start here.", "You started this Lesson and have made 3 of its 7 decisions.", "You
    have done the Lessons it builds on.", "It comes next in the order of the Lessons.") and the link
    `Start <name>` or `Resume <name>`. When every Lesson is complete it says "You have done every
    Lesson." The choice is `suggestNext` in `packages/shared/src/content/course.ts`: the Lesson
    most recently started and not finished; else the first in the course order whose prior
    knowledge is complete; a Player whose band is casual or club skips the beginner Lessons and
    counts them as known, except the three `HABITS` (Spot the threat, Blunder check, Checks, captures and
    threats), which come first for them: "This is most of what sets stronger players apart." (`course.test.ts`). The band is `bandFor(level, rating)`, as for the
    popularity tables: a linked rating's band wins over the Player Profile level, so a casual Player
    rated under 1400 starts with the beginner Lessons (`lesson.spec.ts`, "a casual Player whose
    linked rating is under 1400 …"), and the card says why: "Your rating on Lichess is under
    1400, so the beginner Lessons come first." Like every screen, the catalogue opens at its top
    when reached from another one (first run's `Start with this Lesson`, `first-run.spec.ts`).
  - Browser Back from a Lesson restores focus to the card that opened it.
  - The navigation `Tracks`: a link per track ("Themes", "2 of 6 complete") that scrolls to the
    track and moves the focus to its heading.
  - Each track: a heading, a line on what it covers, then a list per level named like
    `Themes, Beginner`, in the course order. A track with no Lessons yet says so. Each card is a
    link named `<Lesson name>: <status>` (`Not started`, `3 of 7 decisions`, `Complete`) showing
    the name, the goal cut to two lines, "Opening code C54 · as White · 7 decisions" (openings) or
    "6 decisions", and the status; once started, the status alone counts decisions ("2 of 7
    decisions").
- `Back to the Lessons` beside the heading (under it on a phone), the same on the intro, while
  playing and on Play it out.
- The intro (region `About this Lesson`): "<Track> · <Level>", `What you will learn` with the goal,
  the list `It builds on these Lessons` with a link per prior-knowledge Lesson and its status (a
  beginner Lesson the Player hasn't started reads "Optional at your level" for a casual or club
  band, which counts it as known, unless it is one of the `HABITS`; `Start the Lesson` is never disabled), the intro text, and "Text adapted from <credit>" only when the text is kept from Wikibooks or
  Wikipedia. An opening shows its part's text here too (it has no `Position` region while played),
  and one whose moves come from elsewhere than its intro text says "Moves from …".
- `How moves are written`, a `<details>` closed until opened, in the intro and beside the board
  while playing: squares (files a to h, ranks 1 to 8), K Q R B N and no letter for a pawn, x, the
  extra letter in Rdd1, +, #, O-O, O-O-O, =Q, and "12." and "12..." for White's and Black's 12th
  move.

- `Start the Lesson` / `Resume the Lesson`; progress saved per decision. However fast it is
  clicked, the first prompt ("What are your options here?") shows once.
- The header line counts the decisions ("Decision N of M", then "Lesson complete") beside
  `Back to the Lessons`; the board stays in view and the Ask box is docked under the Lesson's
  panel (see `board-and-engine.md`). Arrow names end in their kind: `(best)`, `(other good move)`,
  `(threat)`, `(went wrong)`, `(reply)` or `(played)`.
- A tempting move (Blunder check only): the board shows it played, the prompt says "You play f3. Now
  play Black's best answer." and the opponent's pieces move. The best answer, or one about as good,
  brings "You found Black's best answer." with its note, then `Continue` to "You know Black's best
  answer to f3. What do you play?" from the position before it. Another move says "Black has a better
  answer." with `Try another move` and `Show the best answer`. No Coach call, no thinking box and no
  `Why not` here, so it is the same without a Coach. In this Lesson any Best or Good move is right:
  "That is safe too. The Lesson plays Rfe1." with that move's note, and the Lesson goes on from Rfe1.
- `Hint` then `Show the move`, at the end of the header line, so on a phone the arrow is in
  view with it. After a Hint the focus stays on the button, now Show the move. Show the move gives the Lesson's move ("The Lesson’s move here is X." with an orange
  arrow), never another move the Engine likes as well; it is said once per decision: another click
  only brings the arrow back. After a Hint, on a phone the Coach panel comes under the board too.
  A Hint names no move in its words either: it arrives once the guard has checked it (no words
  stream), and one that names a legal move, in notation, with a figurine or in words, becomes "Look
  at every check, capture and threat in this position, for both sides, before you choose your
  move." (see `puzzles.md`).
  A move played after Show the move counts apart in the summary ("1 after Show the move").
- After each choice the region `Your choice` says "You played <move>" with its Move Grade
  ("Checkmate!" or a stalemate when the move ends the game). Then come the app's own words, at once
  and with no Coach call: the Lesson's note after its move, or what another move does or allows
  (`lib/other-move.ts`; sent along as `lesson.shown`). The Coach's words come below them and add to
  them. Nobody has to wait: `Continue`, `Try another move` and `Continue with the
  Lesson’s move` work while the Coach answers, and drop its call. What follows depends on the move:
  - The Lesson's move: the table of how often players at the Player's level choose each move
    (openings, where the games database has enough games), `Continue`, and the key idea when the
    part ends. The Coach gets the Lesson's notes. A move that gives checkmate counts as the
    Lesson's move (`lesson.isLessonMove: true`, no notes when it is another mate) and ends its
    part: `Continue` goes to the next part, or to Lesson complete with the Player's checkmate left
    on the board (`decisionAfter`). The Coach's arrows show only the move played and the
    opponent's replies (`lessonArrows` in `lib/arrows.ts`, and a prompt rule): another move for
    the Player, even the Engine's top choice, may be the next decision's answer.
  - Another move: the answer is kept back while the Player may try again. A Move Grade of Best or
    Good says "<What it does.> It is a sound move. This Lesson is after another one here.", a poorer one
    what it allows ("Black plays Rf3+, which …"); only the move's own share
    shows ("24.3% of players rated 1400 to 1799 play d4 here."), never the table, no arrow giving away the move, no
    note, no key idea and no Why Question box. The buttons are `Try another move` and `Continue with
    the Lesson’s move`, side by side on a phone; `Try another move` clears the arrows
    and the typed reasoning. The Lesson turn sends `lesson.isLessonMove: false`, and the desktop's
    brief then has no candidates but the moves the typed words name (`asked`; a sound one without its line), no notes, only the move's own popularity
    (`lesson: { …, isLessonMove: false }`), a `focus` with no `keyIdea`, and nothing of the Engine's lines past the replies: each
    reply's `line` and the threat's are empty, and `move.result` names no move; the prompt tells the
    Coach to explain the move and what it allows, never another move for the Player.
  - Words typed with another move that name the Lesson's own ("why cant i just play rb8?", after Kxd3 in
    Back-rank mate) say "You thought of Rb8+ yourself, and it is a sound move here. Take this move back
    and try it.", with no Coach call. Any other move named goes to the Coach with the Engine's grade,
    and `board` in the brief says who attacks and guards the squares and pieces named.
  - `Continue with the Lesson’s move` plays it on the board: the region `The Lesson’s move` says "The
    Lesson continues with X, the move it teaches.", with its note, the popularity table, the key
    idea when the part ends and `Continue` (focused). No Coach call; a Why Question asks about it.
  - `Why not g4?`, a secondary button beside `Continue`, once the Lesson's move is out after another
    move at this decision (by `Continue with the Lesson’s move`, or found on a later try). It asks
    about the Player's last other move: a `why` call whose question names both moves, so the brief
    has the Lesson's move as an `asked` candidate, and no `winningChances`. The board keeps the
    Lesson's move and gets no Coach arrow. The button goes once it is answered and stays after an
    empty or failed reply. It isn't offered while the Player may try again, after the Lesson's move
    on the first try, or without the Coach.
  On a phone (below 820px) the card and the Coach come straight under the board, before the region
  `Position`, and the buttons come before the popularity table, so `Continue` shows without
  scrolling even at 390×664 (Safari with its bars), and so do the "sound move" sentence and both
  buttons after another move.
- While choosing, the one place to type is `Explain your thinking (optional)` (sent with the move;
  its example fits the Lesson, e.g. a pin in Pins, else its kind), a two-line box that wraps so the example shows
  whole on any phone; the Coach's Why Question box appears once the move is graded. It names the
  move it asks about, the one just played on the board ("Ask why about 1. e4"; on a phone, where
  the box is narrower, "Why 1. e4?"), or the Lesson's move after `Continue with the Lesson’s move`,
  and the Why Question asks about that same move. Once the Lesson is complete it names the
  variation's move, or reads "Ask about this position" ("Your question" on a phone) on the Lesson's
  own final position. It never names the Lesson's next move. The Ask box stays hidden while
  a decision waits, after another move, or after `Continue`.
- While the Player's choice is shown, the board carries its Move Grade symbol on the square the
  move landed on (`Mistake on g4`, `Best on e4`; none for Good); `Try another move` and
  `Continue` clear it.
- Without a Coach, try Ng4+ in Attack and defence. The card says that it misses a chance to win
  something. Retry and tap `Hint`. The local hint suggests looking for checks without
  naming the move. Play Nxg8+ and check that the Lesson note now appears in the card.
- Every Lesson but an opening shows the region `Position` with the part's title, its text,
  "Position from <credit>" (`Lichess puzzle database, puzzle …`, a Lichess game, `Wikibooks, …`)
  and, only when the text is kept from Wikibooks or Wikipedia, "Text adapted from <credit>" (one
  line, "Position and text adapted from …", when both come from the same page). The text describes
  the part's starting position, so from the part's second decision on it is folded into a closed
  `How this part began`, and the card says what the opponent replied ("Black replied Qxf4+.", with
  "Your king is in check." when it is). A part where the Player changes sides starts with "You
  play Black in this part."
- The screen never shows a part's key idea before the Player's decision: it shows in `Your choice`
  as "Key idea: …" once the part's last decision is played well, and every part's key idea is in
  the list `What you learned` when the Lesson is complete. The Coach's replies may use it after the
  Lesson's move (the fake Coach ends each such Lesson turn with "Key idea: …"), never after another
  move, whose brief leaves it out.
- Every Coach call in a Lesson (the Lesson turn, a Hint, a Why Question) sends `lessonFocus`
  (`{ lesson, learningGoal, keyIdea }`, the current part's key idea); the desktop puts it in the
  brief as `focus`, the same fields, without `lesson` in a Lesson turn, whose `lesson.opening`
  already names it, and without `keyIdea` in a Lesson turn whose move isn't the Lesson's.
- `Continue` to the next decision (one decision per Continue, however fast it is clicked); after
  it and after `Try another move` the focus goes to the board. An opening's prompt says whose move
  it is ("Move 4, Black to play. What are your options here?").
- Once the Lesson is complete its final board is free to explore: a move starts a variation, with
  the step buttons in the thumb bar and `Back to the Lesson` at the panel's top (see `explore.md`). Before that the
  next decision's answer stays kept back (ADR 0012), so the board takes only the decision's move,
  and a refused move says why beside it ("Press Continue for the Lesson’s next move.").
- The region `Lesson complete` at the end, with the Move Grades of the Player's first tries
  ("Your first tries: 4 Best, 2 Blunders."), `What you learned` (the key ideas),
  `Your next Lesson: <name>` (the Lesson `suggestNext` gives with this one counted complete) and,
  when it is another Lesson, `Next in <Track>: <name>` (the next unfinished Lesson in this one's
  track, in the course order), both as buttons; "You have done every Lesson." when none is left;
  `Practise with <Lesson> Puzzles` (for an opening, or a Lesson with Puzzle themes) and, for
  endgames, `Play it out against the Engine: …`. The board keeps no Coach arrow. The card takes the
  focus and, on a phone, scrolls into view, so `Your next Lesson` shows without scrolling.
- Play it out (`#/play-out/<id>`): the region `Play it out` says the goal ("Checkmate the black
  king." or "Promote your pawn."); the Engine answers at full strength; `Start again` resets it;
  reaching the goal says "Well played!"; losing the pawn says "Your pawn is gone, so it can no
  longer promote."; a draw says why ("Neither side has enough pieces left to give checkmate, …").
  `Show the best move` draws the Engine's move for the Player. The panel counts the Player's
  own moves. Both kings should be visible on opening at 1024 by 600.
- No Winning Chances bar, in a Lesson or in Play it out: it would give the answer away. No Coach
  brief in a Lesson carries `winningChances` either: Lesson turns, Hints and Why Questions
  (`lesson.spec.ts`).
- Every Lesson's text is written for OpenChessCoach today, so no note carries a credit. A text kept
  from Wikibooks or Wikipedia would carry its credit link ("Lesson notes adapted from …").

## Drive

Browser: `#/lessons` → the `Your next Lesson` link → `Start the Lesson` → play the main move at each
decision (`data/lessons/<id>.json` lists them as `parts[].mainLine`) → `Continue`. Then
`$C db get lesson_progress` and `$C db get coach_calls`. Screenshots at both sizes:
`$C screenshot --route "#/lessons" --width 390 --height 844` and
`$C screenshot --route "#/lesson/<id>" --width 1280 --height 800`.

## Proof

- `lesson_progress` has the Lesson with `completed: 1` at the last step.
- The catalogue link reads `Italian Game: Complete`, or `Italian Game: 1 of N decisions` part way;
  the `Your next Lesson` region has moved on to the Lesson complete card's `Your next Lesson`.
- `coach_calls` has one `lesson-turn` call per decision, and each Lesson brief (`lesson-turn`,
  `hint`, `why`) has `focus: { lesson, learningGoal, keyIdea }` (no `lesson` in a `lesson-turn`)
  with the key idea of the part on screen; a `lesson-turn` with `isLessonMove: false` has no
  `keyIdea`.
- `lesson.spec.ts` covers the catalogue's tracks and next Lesson, which moves on when a Lesson is
  finished, the intro's goal, `It builds on` links and `How moves are written`, `lessonFocus` on
  every Coach call through a whole `thinking` Lesson (the Why Question after the end has no move),
  and the catalogue and intro at 390×844 with nothing wider than the screen. It also covers a
  move that isn't the Lesson's, poor (Italian Game 1.g4) and sound (1.d4), with the brief that
  keeps the answer back and `Continue with the Lesson’s move`; the part text folded after the
  part's first decision (What the pieces are worth); `Back to the Lessons`; Hint and Continue in
  view at 390×664, and the "sound move" sentence and both buttons too; a casual Player rated
  under 1400 sent to the beginner Lessons, with the line that says why; another checkmate in Mate
  with king and queen counted as the Lesson's move, then Lesson complete in view at 390×664; and a
  Coach arrow for another move for the Player left off the board after the Lesson's move.
- After 1.g4 and `Continue with the Lesson’s move`, `Why not g4?` gives a `why` brief with
  `move.san` `g4` and `e4` marked `asked` ("once the Lesson’s move is out, Why not asks the Coach
  what the Player’s own move missed").
- In the Italian Game, 1.g4 shows one symbol on g4 (Inaccuracy or worse) and 1.e4 shows
  `Best on e4`.
- In the Italian Game there is no Ask box while the Player decides; after 1. e4 it reads "Ask why
  about 1. e4" and the `why` brief's `move.uci` is `e2e4`; after `Continue` it is gone again ("the
  Ask box names the move the Player just played, and shows only once the decision is made"). After
  1.g4 and `Continue with the Lesson’s move` it names the Lesson's move ("a poor move that isn’t the
  Lesson’s keeps the answer back, …"). At 390×664 it reads "Why 1. e4?" in 16 px type with the
  longest labels whole (`puzzles.spec.ts`, "on a phone the Ask box fits the longest move it can
  name, in Puzzles and in Lessons"). Once the Lesson is complete it reads "Ask about this
  position", then "Ask why about <the variation's move>" with a `why` brief about that move
  (`explore.spec.ts`, "a complete Lesson’s final board takes moves; …").

## Gotchas

- When the desktop can't be reached, the browser's Engine grades the move and the Coach's
  features are greyed out. `Show the move` needs no Engine: it shows the Lesson's move.
- `npm test` checks every Lesson line is legal, every position is credited, any kept text keeps its
  credit, and no uncredited text keeps 8 words in a row from the earlier Wikibooks and Wikipedia
  texts in `data/open-texts.json` (`content.test.ts`). `node data-prep/engine-check.ts` checks every main-line move the Player is
  asked for is Best or Good at depths 10, 14 and 16 (pass the ids you changed: all of them take a few
  minutes); `npm test` checks it at depth 10 on every Lesson (`lesson-engine-1.test.ts` and `lesson-engine-2.test.ts`). CI also runs
  the deep check on the moves a PR adds: depth 22 with headroom below an Inaccuracy, and the Lichess
  tablebase in endgames of 7 pieces or fewer (`data-prep/deep-check.ts`). The Lesson
  journeys walk an opening, a Theme, an endgame and a `thinking` Lesson in the browser, not the
  whole catalogue.
- Journeys read goals, key ideas and prior knowledge from `data/lessons/`, never from the journey;
  the data check makes sure none is empty.
- The seed's Player is casual with no rating linked: `suggestNext` gives them the three habits, then skips the other beginner Lessons while intermediate
  ones exist. Change the level in the Player Profile to see a beginner's next Lesson.
- Popularity comes from about 5 million Lichess games (2013 to 2015). Deep in a line, where fewer than
  20 games at the Player's level reached the position, it is missing and the table is hidden.
