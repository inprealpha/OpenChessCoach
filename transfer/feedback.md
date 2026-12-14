# What changed for the piece?

> **Release note.** These examples and the 244 exact caption checks refer to the earlier implementation. The [later comparison](revisions.md#feedback-changed-too) records 108 wording changes and one additional caption.


A player who found a good alternative should get one board fact they can check. The simplest useful ending is to replay the capture they just found, with their repair in place. Follow the **same piece**. Its new square and the opponent’s way of taking it can both change.

## Four short turns

Use the actual colors, SAN and move numbers. Keep the board facing the player’s color. Name the side the learner is playing each time it changes. Keep the hypothetical line separate from what happened in the game.

| Turn | Example prompt | What the app does |
|---|---|---|
| 1. Invent | “Your plan is to castle. Play Black. What could Black do first to make castling a mistake while keeping it legal?” | Start one move before the decision. Accept any legal setup Q that leaves the plan X legal and leaves time for a reply. Otherwise let the player try again without spending a search. |
| 2. Show | “White castles. Show Black’s reply.” | Play X automatically. Display its actual SAN on this board. Grade the submitted Q and reply R together. If accepted, replay the short line. “The pawn from d5 takes your bishop on c4.” |
| 3. Repair | “Back to …d5. Play White. What would you do instead of castling?” | Rewind to immediately after Q. Grade the submitted move Y against this board. Reveal a verified alternative after an attempt or on request. |
| 4. Compare | “What changed for your bishop?” | Toggle between Q X and Q Y. Point to the very same bishop. “Bd3 puts your bishop on d3. It cannot be taken on the next move.” A single optional replay shows a verified exchange when one exists. |

Turn 4 is feedback. It adds no compulsory test, clock, penalty or mastery credit. If the player chooses another legal repair, rebuild this comparison for that move. A hint can reveal the setup or a repair. Record that help separately from first attempts.

If Q or the reply is rejected, preserve the distinction between a poor first move and an insufficient punishment. If a search disagrees with itself, leave the attempt unscored. If the historical line differs, show it as a separate short row marked “In your game”. Even when Q was played, R may be hypothetical. A generated danger says nothing by itself about a player’s weakness.

## Shared application API

Import `counterplayFeedback` and `checkedCounterplayFeedback` from `@chess-coach/shared/counterplay-feedback`. After the same Q, R and Y pass both grades, call `counterplayFeedback(card, q, r, y)` synchronously. Only if it returns `undefined`, optionally await `checkedCounterplayFeedback(card, q, r, y, session, signal)`. A missing result keeps the accepted verdict. Cancel on navigation or a changed answer.

The return value contains `caption`, `planSquare`, `repairSquare` and `continuation`. Highlight the same piece after Q X and Q Y, using the player’s king for a mate contrast. Replay the zero to two UCI moves only from the position **after Q Y**. The appendix prototype’s diagnostic markers serve a different purpose. The application always returns the two corresponding piece squares.

[A comparison using recorded engine readings](check-feedback.mjs) covered 144 stored answers, 88 other accepted submissions and 12 lines from the four built-in examples. All 244 matched on captions, abstentions, continuations and search counts. Each returned square held the expected color and role. Every continuation replayed legally. The focused application tests also check rook identity, cancellation, repeated requests and conflicting searches.

## A narrow implementation

The [reference function](feedback.mjs) accepts a completed card, the submitted Q, R and Y, an optional existing engine session and a cancellation signal. The caller owns grading. Run it **only after** both proof and repair passed for the same card, history, Q and engine session. Keep the submitted moves in the request identity. Drop late results after navigation, restart, another answer or a worker change. If the learner takes a hint, substitute a repair returned for the accepted Q. A repair cached for a different setup has no standing here.

1. Rebuild the full history and both legal continuations Q X R and Q Y. Respect repetition, the fifty-move limit and every other game end. If R gives mate and no mate in one exists after Y, say that. Leave other terminal claims to the existing outcome display.
2. For a non-pawn capture, count the value R took, less any value X took, less the largest immediate legal recapture on R’s destination. Use 1, 3, 3, 5, 9 and account for a recapturing promotion. Require at least two pawn units before offering a simple material contrast. Skip promotions by X, R or Y in this small version. The count describes three plies at most and proves nothing about final material.
3. Map the captured piece back through X to the board after Q, then forward through Y. Track the rook as well as the king when either move castles. Verify color and role on both boards. Two same-colored rooks can trade jobs. An empty original square, changed SAN or illegal original reply alone proves nothing about the piece.
4. Enumerate **every legal immediate capture of this piece** after Y. Legal moves account for checks and pins. Apply the first applicable row below. Beyond an immediate legal fact, state only a conditional continuation. Never describe the opponent’s try as forced or best.

| Board evidence | Feedback | New engine roots |
|---|---|---:|
| No immediate capture | Name where the piece is. If Y takes the attacker, or preserves a verified blocker on a sliding line, name that change. If Y gives check, limit the claim to this turn. | 0 |
| One capture and the player can answer it with immediate mate | Show the conditional mating move after verifying checkmate on the board. | 0 |
| One capture and Y first took material at least as valuable | Name both captures in order. “cxd4 takes a rook first. If they play Qxd8+, they take your rook in return.” | 0 |
| One capture and a supported continuation | From the full history through Q Y and that capture, search the best response and confirm it in a restricted search. Show a recapture of sufficient value or a queen promotion with a capture that offsets the loss. | Up to 2 |
| Ambiguous identity, modest or unclear material change, several captures, terminal try, unsupported continuation or unavailable search | Give the accepted verdict and show the submitted moves. Omit the explanation. Nothing is deducted. | 0 to 2 |

Each optional root uses a fresh hash, one thread, one variation and 150,000 nodes. Require the same legal first move from the restricted search, no more than 90 centipawns behind the unrestricted score and a Good or Best grade when the forced score is compared independently. Cap the extra work at **300,000 requested nodes**, after the successful repair. The first verdict is immediate. If a search is unavailable, show the zero-search facts or the plain accepted verdict. A cancelled request must disappear. Never use this optional check to reverse a grade.

The engine-free alternative is simply to omit the continuation row. A legal recapture can be a blunder. A player may read even a factually correct “you can recapture” as advice. A failed or unsupported search should never fall back to the cheapest legal recapture.

## Cases worth testing

| Case | What the explanation must respect |
|---|---|
| Castle | …d5 O-O …dxc4, then Bd3. The bishop moved to d3. Nobody can immediately take it there. |
| Guard | Na4 …a6 Nxc5, then …Bb6. Nxb6 is legal, and …axb6 is a verified response. For Be3 …a6 Bxc5 with …d6, Bxc5 remains legal and …dxc5 is available. |
| Bishop | Bg4 …Rc8+ Bxc8. With …R8e4 the rook that was lost moves to e4. With …R1e4 it stays on e8. |
| Knight | …Bg4 Ng5 …Qxg5, then h3. If …Bxf3, Qxf3 is preferred. The cheaper gxf3 is an Inaccuracy at both tested budgets. |
| Different target | In case 27, …exd4 Nc3 …dxc3 takes a knight, while …d5 Nc3 …dxc4 takes a bishop. Both pass. Read the submitted line. |
| Blocker | In case 28, …Qa5 Na4 …Qxd2. The repair h3 leaves the knight on c3 in the queen’s diagonal. |
| Replacement with tempo | In case 10, Nb7 …Qa5+ Nxa5. After …b2 the same queen is still available on d8. Nxd8 allows …bxa1=Q+. Immediately taking the knight with …Rxd8 is a Blunder. |
| Exact same capture | In case 94, Qe7 …c4 Qxd8+ and Qe7 …cxd4 Qxd8+ lose the same rook. Only the second line has already taken White’s rook on d4. |
| Missed mate | In case 220, Qd6 …Rad8 Qxf4. After …Nxg2, if White plays Bxg2, Black has …Qxg2#. Simply playing …Bxg2 misses mate. |

## When a short explanation should be withheld

In the guard example the open grader accepts **7.Bd5 a6 8.Bxc6** and the repair **7…d6**. Black can play **8…bxc6** on either board. The capture, target, recapturing pawn and immediate exchange are identical. The tempting explanation “now you can take back” teaches a false difference.

After the common exchange, White can try 9.Nxe5. With the pawn still on d7, this is the engine’s first choice. With the pawn on d6, 9…dxe5 takes the knight. At 150,000 and 450,000 nodes, the restricted 9.Nxe5 scored +105 and +89 centipawns in the first line, −356 and −352 in the second, from White’s perspective. These are finite estimates. The pawn’s ability to take the knight is a board fact.

For a manually verified lesson, ask “Both lines trade on c6. Which pawn does …d6 protect?” Let the learner play Nxe5 on each board. The automatic short explanation should abstain here. Following the next exchange on every branch would need more work and stronger evidence.

## A later test

Use a different completed game. On the same opponent setup, show either the costly proposal or an independently accepted repair. Hide the source of the proposal and the paired alternative. Randomize which version a player sees. Include other trials where the original move is good, so remembering the game cannot reveal the answer. Ask “Would you play this move here?” If the player declines, ask for a concrete reply. Score keeping good moves and rejecting bad ones separately, with equal weight. A policy that ignores the proposed move has identical information in the two versions and scores 50% in a balanced comparison. Avoid using repeated views of the same position to claim retention.
