# Where was your idea right?

> **Release note.** The full move sequences of the 1,400 source games stay outside this release. Use [the local reconstruction instructions](MEASUREMENTS.md#sources-and-limits) in a private working copy before running the corpus checks. The [puzzle subset](puzzles.json), recorded comparisons and model summaries remain available.


A coach can look for a version of the learner’s game where **their calculation still works and the move they overlooked disappears**. That gives the learner a reason to keep a good idea and a precise way to improve it.

This is an offline research prototype. One public game supplies the main position. The learner’s statements, the teaching choices and the dialogue are illustrative. No human learning outcome or language model performance was measured. See [the measurement notes](MEASUREMENTS.md) for the chess checks, negative results and reproduction commands.

## The lesson in one game

The demonstration reaches the same position as a public January 2025 game after 7.Rxd1 by a different opening move order. From there the continuation is unchanged.

    1. Nc3 g6  2. d4 d6  3. e4 Nf6  4. Bf4 Bg7  5. e5 dxe5
    6. dxe5 Qxd1+  7. Rxd1 Nh5  8. Nd5 Na6  9. Bxa6 bxa6
    10. Nxc7+ Kf8  11. Rd8#

Imagine you played Black. A coach reviewing your game could ask one optional question. **“After you played …Na6, what did you expect White to do?”** You can move a piece, speak, or skip. No learning questionnaire is necessary.

> **You**  I thought they’d fork me on c7. My knight can take it.
>
> **Coach**  Yes. I found another version of this game where your defense works. Want to play White for a minute?

The coach has searched legal alternatives to White’s last move. After either 8.Nd5 or 8.Nb5, the sequence 8…Na6 9.Nxc7+ leads to **the same position**, down to the move counters. Black really can answer 9…Nxc7. The learner has calculated a useful line. That is a concrete reason to take their idea seriously.

| What White did on move 8 | Can White play 9.Bxa6 after …Na6? | What that tells us |
|---|---|---|
| Nd5 in the game | Yes | The bishop on f1 reaches the defender on a6. White can remove it before the fork. |
| Nb5 in the generated alternative | No | White’s own knight occupies b5, blocking the bishop’s diagonal. |

The same defense scored quite differently on the two boards. Native Stockfish 17.1 chose …Na6 first after Nb5 at a 500,000-node budget. After Nd5 Na6 it chose Bxa6 and evaluated the position at +490 centipawns for White. Maia-3, given hypothetical ratings of 1500 each, assigned …Na6 approximately 74% and 26% respectively. These are engine estimates and population predictions. The student’s reasons come from the student.

### The moment a learner changes the lesson

> **You**  Wait, I did see Bxa6. I was going to take the bishop back.

The coach discards the planned exercise about spotting the bishop. It sets up the board **after 9…bxa6** and hands you White. Black had 29 legal moves after Bxa6. The pawn recapture was a choice. Once it was played, the only route to mate within two moves was 10.Nxc7+ Kf8 11.Rd8#. An exhaustive reply check supports that statement.

> **You**  I thought I could go to d8 after the knight check. Can we finish next time?

The coach saves the exact question with permission. At the next session it asks you to trace the square the knight left. Moving off d5 cleared the d-file for the rook on d1. The rook now controls d7 and d8.

The next surprise is an answer to your own calculation. Change **7…Nh5 to 7…Nfd7**. The moves through 10.Nxc7+ still work. Now a knight on d7 blocks the rook, and both …Kd8 and …Kf8 are legal. Black is still worse. This variation isolates a legal escape, with no recommendation to play the earlier knight move.

### Four possible next steps from the same game

| What the learner says | What the coach can do | What would change the plan |
|---|---|---|
| “I covered the fork.” | Let them play White, then find the defender White can remove first. | They had already foreseen Bxa6. |
| “The pawn can recapture.” | Start after the recapture. Let the player finish as White. | They calculated the knight check and dispute a king escape. |
| “The king goes to d8.” | Test the king’s escape with the rook line open and blocked. | They recognize the line unaided. Withdraw the cue on the next fresh position. |
| “I saw the whole thing. I was out of time.” | Offer to stop or revisit one decision without a clock. | Their own preference and later comparable decisions under similar time pressure. |

An absent explanation stays absent. Conflicting reports trigger a short clarification or a skip. A later correction invalidates a prepared exercise. A correct reply after a hint is recorded as assisted. A repeated board or its sibling cannot become fresh evidence by waiting a week. The demonstration implements these narrow distinctions for one game.

## A month of teaching

One later game begins 1.e4 c5 2.Nf3 Nc6 3.Bb5 e6 4.Bxc6 bxc6 5.O-O d6 6.h3 Ne7 7.d4 cxd4 8.Nxd4 c5 9.Nb5 Bb7. Give the player White. Ask for a move and an expected reply. If they choose Nxd6, Black has Qxd6 or Kd7. Change only …Bb7 to …Bd7 and Nxd6 mates. The bishop takes away a flight square and blocks the queen. Both positions made the same knight move Maia’s first choice. The requested reply distinguishes what the learner saw.

A second game starts 1.e4 b6 2.Qf3 Bb7 3.Bc4 e6. The recorded player tried Qxf7. Black’s only reply was Kxf7 because the pawn on e6 blocked the bishop. After …e5 instead, Qxf7 mates. Keep a record of whether the learner found the answer independently, needed a cue, or declined.

A third game turns the idea into a king escape. On the supplied board for case 247, 32.a4 Bd5+ permits only 33.Ka3. After 32.a3 Bd5 the king has no escape. These are separate source games selected for teaching. Their generated companions are practice. After a position has been taught, reserve new games for subsequent assessment.

**Prevent answer leakage.** Show the board before the choice. Hide suffixes such as + and #, legal destinations, engine arrows, centered topic titles and automated mate announcements until the learner commits. A targeted question tests prompted recognition. A first move with an independently supplied reason tests a different ability. An alternative good move can leave the intended question unanswered.

## How a private teacher could use the evidence

- **Invite a correction.** The coach can state its next assumption as a question. A learner may choose a different explanation, say that several applied, or decline. Keep a correction linked to the specific decision. A later result cannot establish what they were thinking earlier.
- **Look for a strength.** Try to prove the learner’s forecast on a second board. Ask them to teach it back, perhaps by choosing the single move they would change. On another day, the coach can play the learner’s own idea and let the learner beat it. This can be delightful even when there is no clear diagnosis.
- **Test a teaching choice.** Compare two tolerable ways of working on matched but distinct lesson families. One asks the learner to name the vacated square. The other hands them the opponent’s pieces. Randomize which family gets which approach before observing results. Keep time, difficulty bands, prior familiarity and assistance comparable. Reserve a separate delayed first attempt for each family. Do not make a coaching method compete against a learner’s explicit wish to stop.
- **Fade help.** A later independent success can justify omitting a cue next time. If the learner finds the answer only after a prompt, try a smaller hint on a fresh example. Watch effort and willingness separately from correctness. Success on a prompted exercise does not establish over-the-board transfer.
- **Learn from a miss by the coach.** If a forecast fails, save the exact prediction, the observation that contradicted it and what would distinguish the remaining explanations. Search for disconfirming cases in later consented games. A single move can fit several explanations.

The central risk is a self-confirming diagnosis. A system that selects only examples about a presumed weakness will manufacture a record dominated by that weakness. Reserve unrelated decisions, retain denominators and uncertainty, record cue exposure, and let a learner close a topic. A practical choice such as offering less help is easy to reverse. A claim that one method reliably teaches this person needs substantially stronger evidence.

## What is executable

Read [the sample dialogue](dialogue.txt) or run `npm run demo` to replay it and `npm test` to check the rules and evidence handling. See [the reproduction steps](MEASUREMENTS.md#reproduce-the-work) for dependencies.

The program uses explicit fictional intent labels and deterministic prompts. It performs legal move searches, checks alternative lines, serializes and reloads local state in memory, responds to revisions, and excludes cued or repeated answers from first-attempt counts. The correction parser, timing preferences, production access controls, real learner and language model are outside this experiment. The game search itself already works without a language model. A useful agent would decide which question is worth asking, handle the learner’s words and exceptions, propose the next discriminating exercise, and drop a theory that stopped predicting the learner.
