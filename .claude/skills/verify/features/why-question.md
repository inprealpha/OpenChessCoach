# Why Question

The Player asks the Coach why a move is good or bad. The client sends only the position and the
move; the desktop's Engine works out the facts for a compact brief (ADR 0007); the Coach
explains; any move the Coach shows that the Engine never suggested is stripped (ADR 0002,
ADR 0004).

**Reached from:** the region `Coach` beside the Board, a Review, a Lesson or a Puzzle. Select a
move, then `Ask the Coach why`, or type a question. On the phone [Scoresheet](scoresheet.md),
tap `Ask why` at the foot of the screen. Repeat with the description open. Check that
`Your Why Question` has focus and that `Close question` returns to the same position.

## Drive

```bash
$C ask-why --fen "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2" --move Nf3
$C coach script --reply '{"text":"Try this.","moves":["a2a4"],"arrows":[{"uci":"a2a4","brush":"green"}]}'
$C ask-why --fen "<same fen>" --move Nf3      # the scripted move is stripped: "stripped": 2
$C db get coach_calls                          # the brief, the raw reply and what was stripped
# A question naming a move the Engine didn't list: 4. Nxe5 after 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4
$C ask-why --fen "r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4" --move O-O --question "Why not Nxe5?"
```

## Proof

- The reply's `moves` and arrows are all in the desktop Engine's candidates; `stripped` counts the
  rest.
- `coach_calls` has one row per call with `job: why`, the brief (under 3,500 characters) and the model.
- In the browser, the scripted non-Engine arrow never appears on the board (`board.spec.ts`).
- The brief has `winningChances` only when the question, or a Wish, asks for a number ("what are my
  winning chances?", "how much did it cost?"). Otherwise `move.standing` says who stands better in a
  word ("White is better"), and neither is there where the screen hides the bar (`coach.test.ts`).
- Those `winningChances` are the numbers the Winning Chances bar shows either side of the
  move, and the fake Coach repeats them ("Before it, White’s winning chances: 54%. After it, …").
  On the Board they are the Engine's best line in each position: 54% and 54% around 3. Bc4
  (`board.spec.ts`). From a Review the request carries `gameId`, and the desktop scores both
  positions from the Review's graded moves, as its bar and key moments do: 35% and 19% around
  12. Bg5 (`imported-game.spec.ts`, `coach.test.ts`). A mate counts as the bar counts it, from the
  position after the move: "White mates in 1" after 17. Qd6+ (`coach.test.ts`). Where the screen
  hides the bar, in a Lesson or a Puzzle, the request says so (`hideWinningChances`) and the brief
  carries none; a Hint never does.
- A move the question names in SAN ("Why not Nxe5?"), legal in the position and not the move
  itself, is in the brief with `asked: true`: marked among the candidates when the Engine listed it,
  and otherwise graded on the desktop's Engine (one more search each, at most two moves, Why
  Questions only) and added after them with its Move Grade, line, `does` and `result`. The guard
  lets the Coach show it, and name the moves of its line (each where the line plays it) but not draw them, and the fake Coach says "You asked about Nxe5: it is graded Inaccuracy. It
  takes Black's pawn on e5…" with a blue arrow f3 to e5 (`board.spec.ts`). A move that isn't legal,
  or one named only in words, changes nothing (`coach.test.ts`).
- A question is at most 300 characters (`MAX_QUESTION_LENGTH`): the input stops there and shows how
  many characters are left from 50 before it (`board.spec.ts`); the desktop refuses a longer one with
  "A question can be at most 300 characters." (`coach.test.ts`). If a longer one is forced past the
  box, the panel shows that error, keeps the question in the box to shorten, and shows no "You: …"
  line for it (`board.spec.ts`); a Lesson's typed explanation is refused the same way
  (`lesson.spec.ts`). Any failed call takes the Player's words back out of the conversation.

- **A follow-up.** Asked with the same `threadId`, on this move or another, the brief's `summary` has the
  last four questions as "About 12. Bg5: Player asked: … Coach said: …", the last answer up to 400
  characters and older ones up to 100 (`coach.test.ts`). In the browser one conversation goes on while
  the Player steps through a Review.

- **What the Player was thinking.** On the Player's own Mistake or Blunder in a Review the empty box
  reads "I played 12. Bg5 because…"; on a phone, under "Ask about 12. Bg5", "I played it because…".
  Every other move, the opponent's included, keeps "Ask why about …" ("Why …?" on a phone), and so
  does a game that isn't the Player's. What they type is an ordinary Why Question: one row in
  `coach_calls` with their words in `question`. Once they have asked about the move, the
  plain placeholder is back. Sending the box empty still asks why
  (`own-thought.spec.ts`). A second chance that is over asks the same (`second-chances.md`). The `why` instructions tell the Coach to answer that thought first, from
  the facts, and to end with the better move; only a real Coach shows that.

- **A Wish (ADR 0031).** When the Coach finds a way of being taught in the typed message, its answer ends with
  "Always answer like this?", the Player's words, `Always` and `Just this time`. Script it with
  `$C coach script --reply '{"text":"…","wish":"short answers please"}'` and type those words in the question: words
  the Player didn't write are never offered. `Always` adds the line to `wishes` in `settings`
  (`$C db get settings`), and the next brief of a Why Question or a Review moment carries it in `wishes`, with
  the game's `opening`. Settings lists the lines under `How the Coach teaches you`, adds and deletes them
  (`wishes.spec.ts`, `wishes.test.ts`).

## Gotchas

- Engine facts a client adds to `coach.ask` are ignored: the brief in `coach_calls` always has the
  desktop Engine's own (`coach.test.ts`).
- When the Coach is unavailable (`$C coach status --unavailable "Claude Code is logged out"`), the
  panel says why and `Ask the Coach why` is disabled; the board keeps working.
- `$C coach script --limit` makes the next call fail as if the Claude limit were used up. Check again should re-enable the Coach without resending the question.
- Only checked replies appear. Cancel ends a pending request. A slow Hint falls back to a local clue within ten seconds and a Why Question ends by 45 seconds: with what the Engine checked when it checked something, otherwise with an error.
- Changing Coach code needs the real-Coach check from the desktop as well: see
  `.claude/skills/real-coach-check/SKILL.md`.

## Think deeper

The Coach can ask the desktop's Engine about a line from the brief's position and optionally one
move there: in a Why Question on every Coach quality and with Pi (ADR 0028), in a Review moment on
every quality but Thrifty (ADR 0010). The limit is three questions per Why Question and two per
Review moment. Hints, Live Coaching and Lesson turns never
get this tool. A saved check can supply the second reply in [Scoresheet](scoresheet.md).

```bash
$C ask-why --fen "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2" --move Nf3
$C db get coach_questions                      # each question, the Engine's answer or why it was refused
```

- The fake Coach asks one question, what the Engine plays after its best move, and adds "I checked
  with the Engine: after exd5, its best move is …" with that move in `moves`: the guard keeps it
  although the brief doesn't have it. The Coach panel adds "Checked with the Engine:" and the line,
  "2. exd5 Qxd5" (`board.spec.ts`).
- `coach_questions` has one row per question, with its `call_id` in `coach_calls`. A question past
  the third is refused ("Answer now from the brief…"), and the Coach still answers; a question with
  an illegal move is refused with the reason and doesn't count (`think-deeper.test.ts`).
- A move the Coach made up, or one it only played in its own question's line, is still stripped. A
  client can neither turn the tool on for one request nor send Engine answers (`think-deeper.test.ts`).

- **The first look (ADR 0028).** When the question names moves, the app plays them out on the
  desktop's Engine before it asks the Coach, and the answer counts as the first of the three. Ask
  `$C ask-why --fen "<same fen>" --question "What if I play exd5, they take Qxd5 and I go Nc3?"`:
  `checked` has "2. exd5 Qxd5 3. Nc3 …", and `coach_questions` has `{"line":["exd5","Qxd5"],"move":"Nc3"}`
  whatever the Coach then does. The answer has `taken` over the line and `likely`, what people play
  there (in verify mode the fake's captures and checks). Codex and OpenCode, which can't ask for
  themselves, get it too (`investigate.test.ts`).
- **A checked line opens on the board.** On the Board and in a Review the line under the answer is a
  button: it starts where the question was asked, plays out as a variation and leaves the game as it
  was (`board.spec.ts`, `scoresheet.spec.ts`). Elsewhere it is there to read.
- **The limits hold in code**, not in the prompt: `investigate.test.ts` drives a Coach that asks ten
  questions one after another and at once, repeats itself for ever, sends illegal lines, or meets a
  slow Engine. A Coach that runs out of time or turns still leaves the Player what was checked
  ("The Coach couldn’t finish its answer, but this much was checked…").

- While the Coach asks the Engine, the Coach panel shows "The Coach is checking with the Engine
  (question 1)…" (a `coach.delta` with `status`), until the checked answer arrives (`think-deeper.test.ts`).
- On Thrifty the Coach answers from the brief alone, and `coach_questions` stays empty
  (`board.spec.ts`).
- **Tempting moves (ADR 0011).** A Why Question's brief gets the moves many players would reach for:
  marked `tempting: true` on the Engine's candidates and on the move, and the others in the brief's
  `tempting`, each with its Move Grade, line and facts. Verify mode's fake tempting moves are the
  position's captures and checks. After 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. O-O, the fake Coach adds
  "Many players would reach for … here, but it is graded …" (`board.spec.ts`). Each call's tempting
  moves are in `coach_tempting` (`source` fake, the moves and elapsed time). Live Coaching and
  Lesson turns get none. Without Maia-3 the desktop skips predictions (`tempting-moves.test.ts`).
