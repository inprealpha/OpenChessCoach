# A Course in four Tracks, with goals, written fresh

The Learn screens hold a Course from complete beginner to the end of intermediate level, in four Tracks: Themes, endgames, openings, and how to think during a game. The last one teaches habits and plans: for example the Blunder check; Checks, captures and threats; Simple plans; and, at intermediate level, Pawn chains and breaks, Weak squares and outposts, and Good and bad pieces. Each Track has a beginner and an intermediate level. Advanced level is future work and is listed in `docs/course-outline.md` only. The outline is the plan: which Lessons exist, in what order, and what each one is for.

## Every Lesson has a learning goal, and every part a key idea

Each Lesson has a learning goal: one or two plain sentences saying what the Player can do afterwards. It also lists its prior knowledge: the Lessons a Player should know first. Each part of a Lesson has a key idea: one line saying what that position teaches. Writing the goal first keeps a Lesson on one point, and the Coach uses the same words: every Coach call during a Lesson (a Lesson turn, a Why Question) carries the learning goal and the current key idea in its brief, so the Coach stays on the Lesson's point. The one exception is a Lesson turn that keeps the answer back (below): it carries the learning goal only. They are short (a learning goal at most 240 characters, a key idea at most 140), so the brief stays within its budget (ADR 0004). The Engine's facts still decide what is true (ADR 0002, ADR 0009): a key idea never overrides them.

## The Lesson's move is never given away

A Lesson asks the Player to find a move. When the Player plays a different one, the screen gives its Move Grade, says so when it is sound but not the move the Lesson teaches, and offers to try again or to continue with the Lesson's move. A move that gives checkmate is never told to try again: it counts as the Lesson's move, and it ends its part. The Coach's brief for that turn carries no candidates, no Lesson note, no key idea and nothing of the Engine's lines past the replies to the Player's move, where the Lesson's move is often still the best one, so the Coach explains what the Player's move does and allows without naming or drawing the Lesson's move. It keeps the Lesson's name and learning goal. The key idea stays out because it often comes close to the answer ("a piece put in the way blocks the attack"), and a Hint is the place for a nudge. A Hint never names a move either. So a key idea names an idea, never a move its part asks for, in the opening Lessons too: the screen keeps it back until the part is played, and the Coach sees it during a Why Question and the turn after the Lesson's move. An opening's learning goal may still name its moves, since the screen shows it before the Lesson starts.

After the Lesson's move, the Coach's arrows show no other move for the Player, not even the Engine's top choice: an arrow stays on the board while the Player looks for the next move, and that move may be the answer to the Lesson's next decision. The Lesson screen leaves out any such arrow the Coach draws. The brief for the Lesson's move keeps its candidates, so the Coach's words may still compare the move with the other moves in that position, but each line stops before the next decision's answer (changed 2026-12-24). The lines held it at 9 in 10 decisions, and when a Player asked "Why not …?", about 7 in 10 real answers named it.

## The app speaks first, and the Coach adds to it

What the app knows itself shows at once: the Lesson's note after its move, and after another move what that one does or allows, from the searches that graded it. The Coach's words come below when they are ready, and nobody has to wait for them: going on drops the call. The Coach is told what the screen already says.

When the Player typed something with the move, the answer is about that: what is true in it, what isn't, and what it left out. The brief then carries what the board shows about the pieces and squares they named (who attacks them, who guards them, and what the move changed), because the Coach otherwise agreed with wrong claims or said it could not check them. It also says who stands better and only the best reply, since a list of replies crowded out the answer.

After the Lesson's move alone, the Coach says the one thing the note leaves out, in 30 words at most: what the opponent's best answer does to the Player or, if it does nothing, what goes wrong after another move. After a checkmate it says nothing, unless the Player typed something. Below a note, only Opus and Sonnet speak unasked. Haiku, and a Coach whose model we haven't measured, leave it at the note and answer when asked.

After another move alone, the app's words stand by themselves and the Coach isn't asked (changed 25 December 2026, below).

A Player who asks "why can't I just take the rook?" names a move, mostly not in SAN. The desktop reads it from their words and the Engine grades it, so the Coach can answer. Before, it said that it couldn't tell, or argued against the move even when it was the Lesson's own. Words that name the Lesson's move need no Coach: the Player found it, so the app sends them back to play it. A sound move that isn't the Lesson's goes into the brief as sound and no more.

We tested this blind on 261 positions from the Lessons, with simulated learners and with bars set first (December 2026):

- **The Coach stayed on every Lesson turn.** Since 25 December 2026 it stays silent after another move, after a checkmate and, on Haiku, after a right move, unless the Player typed something (below). The app's words alone were clearly less useful than with the Coach's below them, after every kind of move, typed or not, on Haiku and on Opus.
- **Move alone, the Coach's instructions stayed as they were.** A judge found a shorter answer to a move without words less useful on Opus. We changed this on 24 and 25 December 2026 (below).
- **On Opus the answers are about as useful as before.** What changes is that the first words come at once, that a typed thought is settled more often, and that a named move gets an answer.

Simulated learners show that an answer is wrong or beside the point, not that anyone learned.

The judge behind those findings was an AI. Tried on 17 blind picks of the owner's own, such judges agreed 8 to 10 times, about a coin toss, and the owner asks for one plain point.

After another move, the brief keeps the better move back, so the Coach can't know that a free queen was missed. On 120 fresh wrong moves, versions hidden, the app's own words made the main point in 85. In the other 35, Opus brought it 10 times, Sonnet 9 and Haiku 4. Something false was said in 5, 5 and 26 of 120 answers. A simulated Player had found the Lesson's move on the next try as often without the Coach (78 of 196) as with it (78 of 200). So nobody is asked.

After the Lesson's own move, half of the answer repeated the note above it. With the new instructions, 40 fresh answers on Opus had 24 words instead of 66, 28 said something new instead of 20, and none told the next decision's answer, where 3 of 20 did before. After a checkmate, none of 12 answers added anything. A second reading on 119 other moves, with the versions hidden, agreed: on Opus 37 of 40 answers said something new instead of 32, and 3 of 60 said something false instead of 2.

On Haiku the short answers are no truer than the long ones: 28 of 119 said something false, and 25 before. Asked only what the opponent's best answer takes or attacks, it was silent on 43 of 82 fresh moves, and 7 of the 39 answers it gave were false. On the same moves Sonnet and Opus each said something false in 2 of 60. The mark was 1 in 10, so Haiku is silent and Sonnet speaks.

## Nothing is locked

Every Lesson can be opened at any time. The app suggests one next Lesson: the one the Player started and has not finished, or else the first Lesson in the Course order whose prior knowledge the Player has finished. A Player above beginner level is not sent through the beginner Lessons first: for them, beginner Lessons count as finished, also when another Lesson lists them as prior knowledge. Three beginner Lessons are the exception, and come first for them: Spot the threat, Blunder check, and Checks, captures and threats. In 1,600 Lichess games (February 2019), leaving something to take and missing what the opponent leaves made up most of what separates players of 1500 from players of 1800, as they do further down. For a Player of 1500, the first ten Lessons then cover about three and a half times as much of what costs them games. The order for players under 1400 stays: the best order of beginner Lessons covers 15 to 23% more, which isn't worth moving Mate with king and queen for. Locking would stop a Player who already knows a topic, and the suggestion is enough to guide a Player who doesn't.

The Player's level, here and in the "what players at your level play" tables, is the one they chose, or, once a Lichess or chess.com account gives a rating, the band it falls in (under 1400, 1400 to 1799, 1800 and above): the Player Profile then asks for no level. A Player whose linked rating is under 1400 starts with the beginner Lessons, which hold the habits such a Player most often lacks.

## Books guide what to teach, never the text

The owner keeps chess books in a private folder outside the repository: the Steps Method trainer manuals, Levy Rozman's two books, and Yasser Seirawan's three books. They are used only to decide which topics to teach, in what order, and what each Lesson should achieve. They are never copied into the repository. Their explanations, notes and examples are never copied or closely paraphrased, and the Course does not follow any one book section by section. The repository is public, and the books are not ours to publish.

Every position and line comes from open data: Lichess's puzzle database, games database and chess-openings list (all CC0), a famous game as a Wikipedia or Wikibooks page gives it, or a position kept from the earlier Wikibooks and Wikipedia Lessons. Every explanation is written fresh for OpenChessCoach. A text kept from the earlier Wikibooks and Wikipedia Lessons keeps its CC BY-SA 4.0 credit, shown on screen; a test compares every uncredited text with those earlier texts, so a kept text cannot lose its credit by accident.

This supersedes the parts of ADR 0005 and ADR 0008 that said Lesson text is adapted or translated from Wikibooks and Wikipedia. Their rules on open positions, credits and the Engine check still apply.

## The Engine check stays

Every move a Lesson asks the Player to find must be graded Best or Good by the Engine at verify mode's depth and at the desktop's depth (ADR 0008): `node data-prep/engine-check.ts` checks both, and `npm test` checks verify mode's depth on every Lesson. A line that fails is cut where it fails, or another position is chosen. It is never kept with a move the Engine grades worse.

## Consequences

- A Lesson has a Track, a level, a learning goal and prior knowledge, and each part has a key idea. The Lesson data check fails when one is missing, too long, or names a Lesson that does not exist, when prior knowledge goes round in a circle, and when a key idea names a move its part asks for, in any kind of Lesson.
- A fourth kind of Lesson, `thinking`, teaches a way of thinking from several positions. Most are in the how-to-think Track; three are in the openings Track: Opening principles, Opening traps and Gambits.
- Each Lesson has its own source file, `data/lesson-sources/<id>.json`, and `data-prep/course.ts` gives the Course order. `data-prep/lesson-tools.ts` helps find positions in the puzzle database and check lines with the Engine.
- The Learn screens show the four Tracks and their levels, and the Player's next Lesson.
- The books' wording, examples and order are kept out by review: before a Lesson is merged, a reviewer with access to the books compares it with them, and the PR says who did. The books are not in the repository, so no test can do it.
