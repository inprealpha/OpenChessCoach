# Rules

Read the part you are about to change. Each rule is one short sentence. The number is the ADR with the reasons, and the tests under each heading fail when a rule is broken. **(no check)** marks a rule that only you can keep.

`AGENTS.md` has the rules that shape a design, and they aren't repeated here. When agents break a rule twice, turn it into a type, a lint or a test. A new rule goes under its heading in one sentence.

## Safety and limits

Tests: `pairing`, `hostile`, `keeps-running`, `limits`, `running`, `newest`, `system` and `counts` in `packages/backend/test/`; `scripts/test/sandbox.test.ts`; `scripts/standalone-smoke.ts`.

- Pairing also guards the model that a phone keeps (0001).
- No request stops the desktop, paired or not. A full disk, locked data or a broken cloudflared is told to the Player, and the app goes on.
- One device can't keep the desktop from the others.
- The app makes at most 120 Coach calls in an hour, 400 in a day and 4 at a time, also after a restart (0004).
- Text in an imported game is a stranger's. Only an opening name the app knows reaches the Coach.
- One data folder has one running app, and only the folder's owner can stop it from outside.
- The pairing code never reaches a log, a pull request or a comment.
- The lines in `INSTALL.md` work as written on Windows, macOS and Linux.
- Usage leaves the desktop only after the Player's yes, as numbers and fixed words. The Player can read all of it first and have it deleted (0029).
- GitHub is asked for the newest version once a day at most, and told nothing about the Player.
- A preview runs the branch's code where it can't see the machine's files, secrets or Docker.
- Everybody who can open the app is offered its source, as the Maia-3 model's licence asks (0011).

## The Engine and Move Grades

Tests: `grader`, `maia`, `winning-chances` in `packages/shared/test/`; `engine-pool`, `tempting-moves` in `packages/backend/test/`; `board.spec.ts`, `offline.spec.ts`.

- Move Grades follow the Lichess formula, and none is above Best (0002). The percentage a Player reads is what players of about their rating score from there (0033).
- What the Player waits for is searched before the app's own work, and no search takes over a few seconds (0007).
- A position whose Engine breaks off is searched once more, so a Review doesn't fail with it (0007).

## What the Coach is told and may say

Tests: `coach`, `explain`, `given-away`, `engine-tool`, `players-words`, `wishes` in `packages/shared/test/`; `coach`, `game-record`, `prompts`, `investigate`, `tempting-moves`, `real-coach`, `wishes` in `packages/backend/test/`. How a real Coach writes shows only in the real-coach-check skill.

- A move the Engine didn't give is taken out of the Coach's answer (0002).
- Every fact in a brief is true on the board and confirmed by an Engine line (0009).
- A move made in check is explained as the answer to the check. A move that stops guarding a piece names that as the cause (0009).
- A move or square the Player names is read off the board by code, not by the Coach (0009).
- When the Player's question names moves, the Engine plays them out before the Coach is asked (0028).
- While the Player may still find the better move, the Coach's words never give it away, in any wording. The app's own words take that answer's place (0002, 0012, `docs/research/kept-back-words.md`).
- The Coach may look at the Engine and Maia-3 three times for a Why Question and twice for a Review moment, within a fixed time (0010, 0028).
- The Coach gets a new instruction only when answers are worse without it (0035).
- Briefs and answers have a size limit. A follow-up keeps the last answer nearly whole (0004).
- The Coach gives winning chances only when the Player asks for a number (0009).
- Moves that tempt people reach the Coach only with their grade, for Why Questions and Review moments (0011).
- A Review moment says what the Player missed and how the better move deals with it, in 40 words at most.
- The app keeps nothing the Coach concludes about the Player (0020). It keeps a Wish in the Player's own words, after their yes, eight at most (0031).
- The Coach thinks at the effort it was measured at, whatever Claude Code is set to.

## Reasons the app gives without the Coach

Tests: `reasons`, `explain-move`, `prevents`, `puzzle-reason`, `review-words` in `packages/web/test/`; `second-chance-why` in `packages/backend/test/`.

- A reason comes only from the board and the Engine's line. When they show none, the app says nothing (0009, 0016).
- An even trade is no loss, a check alone is no reason, and "it develops a piece" is never one.
- A better move that wins nothing is explained by what it does about the reply, or for its own pieces (0009).
- A mate longer than 3 moves is named with its first move only (`docs/research/mates-players-find.md`).
- A threat is left out when the best move allows it too.
- An opening note names no engine and no grade, in 125 characters at most. What strong players do next is said only where real games were counted (`docs/research/opening-plans.md`).

## Second chances

Tests: `second-chance`, `chance-answer`, `how-common` in `packages/shared/test/`; `second-chances`, `looks` in `packages/backend/test/`; `wrong-try` in `packages/web/test/`; `second-chances.spec.ts`, `two-devices.spec.ts`, `how-common.spec.ts`, `own-thought.spec.ts`.

- They come only from the Player's own games, with no Coach call. Any move graded Best or Good solves one (0016).
- Before the Player answers, nothing says what was played, or whether they went wrong or held. A held position comes only among mistakes (0016, 0019).
- After any move, right or wrong, the Player first plays the opponent's best answer. They can take their move back until then. Whether this is asked never depends on the position (0022).
- While the Player can still try, neither the words nor the line shown give away a move that works (0016).
- New positions and ones that came back take turns, five new ones a day at most. The menu names no number above ten, and nothing names the day a position comes back (0016).
- A mistake whose answer the Player has seen isn't asked as new that day (0017).
- What is done on two devices counts once, at the time it was done, whatever a device's clock says. The desktop grades it again (0007).
- How many others go wrong is said only beside the Player's own mistake, and only when about half or more do (0027).
- The Coach asks for the Player's idea once, after the position is over, and nothing waits for the answer (0016).
- How it works is said on the first five positions only (0016).

## Reviews

Tests: `key-moments`, `testing-move` in `packages/shared/test/`; `games`, `local-review`, `opening-moment`, `testing-moves` in `packages/backend/test/`; `coach-parts`, `score` in `packages/web/test/`; `scoresheet.spec.ts`, `review-words.spec.ts`, `testing-move.spec.ts`, `how-common.spec.ts`, `imported-game.spec.ts`.

- The desktop grades Engine Games during play (0007).
- A Review opens once graded, on the mistake that cost most against people. The Coach then writes one part at a time: one that fails loses nothing else, and no reason is given twice (0021).
- Key moments are the Player's own Mistakes and Blunders, five at most (0004).
- A key moment says why the move failed, what was better, and one line more at most (0030).
- An ordinary move that takes something says what it took.
- A Review names at most one move the Player got right (0027), and asks at most one question about a choice between good moves, with nothing that gives the answer away (0026).
- A game lost on time while winning says so first, and nothing says that a move lost it.
- The Ask box asks why the Player moved only on their own mistakes, and nothing waits (0009).

## Engine Games

Tests: `opponent`, `player-level` in `packages/shared/test/` and `packages/backend/test/`; `looks` in `packages/backend/test/`; `play-on`, `hint` in `packages/web/test/`; `engine-game.spec.ts`, `offline.spec.ts`.

- A rated opponent's moves come from Maia-3, never from a language model. Without it the browser's Engine plays, and the form says so (0018, 0023).
- The next opponent follows the Player's level, read from moves and results and never shown. A pick stays while the screen is open (0018).
- Live Coaching says what a Blunder allows. Only `Show me` or `Carry on` names a sound move they could still play (0009).
- A Hint says what to look at, never the move or its square. Nothing in a game asks the Coach (0009).
- After a Blunder it asks for the opponent's best answer before it gives anything away, never twice for the same move (0024).
- A mistake that was taken back still counts (0024).
- While a game is on, no Winning Chances bar and no Move Grade shows. They come with the result, or with `Analyze` (0032).
- "Play on from here" shows only on a second chance solved while winning (0018).

## Lessons and Puzzles

Tests: `content`, `course` in `packages/shared/test/`; `lesson-engine-1`, `lesson-engine-2`, `lesson-kept-back` in `packages/backend/test/`; `lesson-clue`, `puzzle-reason` in `packages/web/test/`; `lesson.spec.ts`, `puzzles.spec.ts`. CI also builds the Lesson data again and checks new moves deeper.

- Every line is legal, and every position names its open source. A text without a credit keeps no wording from Wikibooks or Wikipedia (0005, 0012).
- Every move a Lesson asks for is graded Best or Good (0008, 0012).
- Every Lesson has a track, a level, a goal and earlier Lessons it builds on. A key idea names none of the moves asked for (0012).
- Nothing is locked (0012).
- After another move, neither the app nor the Coach names the Lesson's move, unless the Player did (0012). So with a Puzzle's move (0009). Once a Lesson's move is out, the Coach isn't told the next decision's answer (0012).
- Every Coach call in a Lesson carries the Lesson's goal, and the key idea unless it would give the move away (0012).
- The Player finds the best answer to a tempting move first, with no Coach call (0022).
- The app's own words come first, and going on never waits for the Coach (0012).

## What the app says about the Player

Tests: `rating`, `play-questions` in `packages/shared/test/` and `packages/backend/test/`; `rating.spec.ts`, `play-questions.spec.ts`.

- "Getting better" comes from a year of the linked account's rating, and only past what luck does nine times in ten (0025).
- A question about play is counted fresh from the games. A gap that luck explains is never called a trait (0020).
- A question about play is offered only if its answer differs for at least 1 player in 20 with 100 games (0020).

## Bringing in games

Tests: `new-games.test.ts` in `packages/backend/test/`, `new-games.spec.ts`.

- Games arrive by themselves only from the account the Player linked. A site that fails is asked less often and isn't mentioned.

## Screens

Tests: `accessibility.spec.ts`, `phone.spec.ts`, `new-games.spec.ts`, `frame.spec.ts`; `spoken` in `packages/web/test/`; `npm run lint`; `npm run test:browsers`.

- Nothing opens over what the Player is doing to ask for something else (0016).
- Every screen works by keyboard, with a screen reader and with large text. A new screen gets a line in `accessibility.spec.ts`.
- A step in the browser's history is made by setting the address, never with `pushState`, which crashes WebKit.

## Measured numbers (no check)

Measure again when Maia-3, the Engine, its depth or the Mistake threshold changes. Each page says how.

- Opponent strengths: `docs/research/human-opponent.md` and `low-ratings.md`.
- Winning chances: `docs/research/winning-chances.md`.
- How common a mistake is: `docs/research/how-common-is-a-mistake.md`.
- How hard a reply is to find: `docs/research/testing-moves.md`.
- What is typical in the questions about play: `docs/research/play-questions.md`.

## Pull requests

Tests: `pr-description`, `protected-paths`, `ci-workflow`, `real-coach-check` in `scripts/test/`.

- A pull request names its issue, proves each "Done means" check, shows evidence from the running app, and says how it was made and tested (0006).
- An agent merges only what the owner approved, once CI has passed (0014). `.claude/skills/build-a-feature/` has the steps.
- The owner reviews `.github/protected-paths.txt`.
