# What did you expect them to do?

**An OpenChessCoach field study · December 2026**

[Try the four games before reading the answers](TRY.md) · [Choose a release](CHOICES.md) · [Verify an upgrade](upgrade/README.md) · [Study index](INDEX.md)

A bishop checks on f7. “I thought the king had to take.” The usual review can show a better move. A coach has a more useful opportunity. Ask the player to turn the board around and find a single counterexample.

In the Italian Game in [Scoresheet](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/1?view=score), try **11…Rxf7**. The rook takes the bishop and the king stays on g8. In the [second game](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/2?view=score), try the same idea after **3.Bxf7+**. The king really does have to move. **Ke7** gets out of check. **Kxf7** also takes the bishop. These two positions alone leave a trap. In both, the answer to “Can the king stay?” matches the answer to “Can another piece take?” Try two more checks before drawing a rule.

| After the check, can Black… | Italian, 11.Bxf7+ | Bishop’s Opening, 3.Bxf7+ | 1.e4 d5 2.Bb5+ | 1.e4 c5 2.Bc4 Nc6 3.Bxf7+ |
|---|---|---|---|---|
| Take the bishop with another piece? | Yes, Rxf7 | No | No | No |
| Keep the king on its square? | Yes, Rxf7 | No | Yes, block with c6 | No |
| Play anything except a king capture? | Yes, Kh8 or Rxf7 | Yes, Ke7 | Yes, every reply blocks | No, only Kxf7 |

In the third position, Black can put a pawn between the bishop and the king. In the last one the pawn on e7 is still at home, right where the king escaped in the second example.

A repeated check alone tells you little about what the player believed. **The question the player chose is worth remembering.** A game can show when to ask it again. An unfamiliar position on another day can show whether the player can answer it independently.

[Which changes belong together?](CHOICES.md) · [Try the four checks and ten more boards](boards/README.md) · [Download the ten exercises](exhibits/Questions.pgn) · [Compare the answers](exhibits/Answers.pgn) · [Read the short studies](exhibits/README.md) · [Browse by research question](INDEX.md) · [Design checkpoints](versions/README.md)

## What changed our minds

| Decision | Test | Consequence for the coach |
|---|---|---|
| Spend a few forecasts on choosing a turn | In [1,280 clocked games](selection/clocked/README.md), two selectors spent 4,836 local forecasts each. They found **745 vs 681** recorded errors. The paired 95% interval for the difference was +45 to +84. | When a listed move is already an error, give half weight to the human probability on moves outside the search list. Use the result to order practice. An unseen move has no grade until it is checked. |
| Compare with a simple memory | On [87,963 first April visits](longitudinal/README.md), weighting a player’s past choices improved average log loss by 0.1835 bits per move. Top-choice matches rose from 42.82% to 49.31%. Only 25,192 visits had a March answer at that key. On those, reusing the most frequent personal move scored **16,891** versus **17,043** for the count forecast. | Most of the extra correct guesses came from a lookup. With one prior answer the more complex rule lost eight hits. Keep the count baseline. Require a new benefit before buying more inference. |
| Test the actual selection decision | [A 2015 archive comparison](memory-lab/maia.md) counted errors across 3,600 exercise slots per sample. The personalized rule found 9 extra errors in the first sample and 16 fewer after an importer repair. We reselected the 1,200 accounts. The samples can overlap and differ in both accounts and histories. Both intervals include zero. | Better prediction can choose the same exercise, or a worse one. Compare selected turns with the strongest cheap alternative, including skipped opportunities. |
| Let a different reply change the lesson | [An opening warning](real-fork-audit/README.md) fired its strict test just 26 times in 154 selected comparisons. In 103 the repeated move was sound on both boards. One opening pattern supplied 73 of the selections. Only 21 qualified at all three search budgets. | Offer the two boards and the chance to try the move. Drop the accusation that the player is repeating a mistake. |
| Keep the recorded reply in direct practice | In [400 deliberately difficult positions](recorded-reply/README.md), both versions offered **261** recapture questions at depth 10. The old one asked about the recorded capture in 168. The new one did so in all 261. Switching captures changed the correct yes or no in 16 cases. At depth 14 we saw 13 such reversals. | Count how often the question tests the game the player is reading. If a different line is worth studying, name it and let the player choose it. |
| Test what an answer proves | [An independent solver](transfer/revisions.md) passed 65 of 144 historical exercises without seeing the proposed plan. With tighter grading, the same proposals still passed 60. With [four independent 50/50 results](trace-skeptic/README.md), one hint led by at least 50 percentage points in 10 of 16 equally likely patterns. The gap was 50 points in eight and 100 in two. | Check the reason, include cases where both choices work or neither does, and count help separately. A handful of outcomes cannot identify a player’s best teaching method. |

The first row is retrospective. Each turn was scored from its pre-move position and history. The selector compared turns across the completed game before the judge graded the recorded moves. **None of these studies measured a causal improvement in a human player’s chess.** The archive reuses some public positions. The [source map](PROVENANCE.md) and the [denominator check](check_denominators.py) separate game, account, visit, search, and exercise counts. In the April study 378 full position keys represent 343 boards under the chess-equivalence rule described there.

## How to divide the work

| System | Give it this job | Check its limits |
|---|---|---|
| Legal move generator | Decide whether a reply exists. Verify every move, a refutation and any claim of “only.” | A legal escape may lose a bishop. Explain that distinction where the player can try it. |
| Stockfish | Compare strength, find forcing replies and look for a tactical reason to retract an inviting suggestion. | Finite search can change its mind. A move might lead its alternatives because every choice loses. |
| Maia | Estimate plausible choices at an appropriate playing strength. Spend forecasts on turns where the ranking can change. | A population estimate cannot say what this particular player intended. Keep the recorded reply, the likely reply and the strongest reply distinct. |
| Language model | When invited, turn the player’s own question into a testable claim, or ask for a missing comparison. | Only offer a supported question. Let the player change or decline it. Keep direct board play available with the model offline. |
| Personal record | Remember an explicit question, the first attempt, help, the position shown and elapsed time. | A replay, a request for help, an interrupted visit and a new unaided answer carry different evidence. Let the player see and remove the record. |

A strong disagreeing move is useful in two directions. When Maia expects a natural reply that fails, show the refutation and let the player defend against it. When a surprising alternative is sound, let the player keep the idea. When all replies lose, look earlier for a decision the player could change. In [one worked example](coach/README.md) every legal reply to Nf6+ allows Qh7#. The useful question is where the queen’s diagonal could have been blocked.

The [blinded comparisons](coach/COSTS.md) tested different evidence, instructions and tools. On the fourth set, the app and the revised coach each passed 13 of 16 cases. The [answerers and judges](coach/METHODS.md) used isolated sessions of the same GPT-6 family. They can share blind spots. We did not compare model sizes. Two model contexts matched all 18 authored [question-routing examples](personal-protocol/README.md), compared with 14 for keywords. They saw the same worksheet. This is a small diagnostic for choosing a question.

For the selected exercise, verify the cheap facts first. Reuse stored analysis. Search a competing line only when it could change the displayed lesson. When expensive claims remain unstable, narrow the wording. The practical cost is front-loaded. In [eight process starts](selection/offer/README.md), the first local Maia request during a new Review took 839 ms at the median. A request in the next Review took 40 ms. The first warm offer with four forecasts took 196 ms. Each median covers eight starts. Reopening an unanswered turn took a median 3.6 ms across 32 trials. These are historical measurements on one host. [Browser probes](worker-cost/README.md) also show why a reproducible experiment needs controlled search state. The [earlier January test](selection/january/README.md) recovered 36 of a 37-error gain at the lower call count.

## Can a personal question come back?

A personal memory system can get the wrong question in front of the right person. In [90 constructed probes on 13 boards](goal-recall/README.md), a Goal about king captures went missing after a bishop check. It came back after quiet 1.e4 because the opening name contained “King’s”. Keyword matching surfaced the intended Goal in 11 of 25 probes. It also supplied a Goal in 52 of the 65 probes meant to stay quiet. A rule fitted to those probes scored 13 of 25 and 0 of 65. We rejected the special case. The player can choose and change a question directly. We have yet to measure how easy that is for players.

I replayed [six games for each of 1,227 public accounts](real-returns/README.md). In game one, 827 could ask whether the king had to move. In the next five games 820 had another chance to ask and 573 encountered the opposite answer at least once. But only 454 of the 827 even reached another UTC date within those games. Of all 2,048 accounts sampled, including those with short histories, 1,306 had the initial opportunity and 1,074 had another. These are opportunities, with no evidence that anyone would take them.

What counts as a good practice position? In 56 of those 820 first returns, any legal move kept the king still. [Preferring a position with a legal king move](real-returns/KING.md) reduced that to 20 and increased first contrasts from 322 to 329. Requiring two legal moves in total as well reduced forced replies from 81 to 35, but first contrasts fell to 312. Preferring the fewest choices increased first contrasts to 385 and reduced positions with both a working and a failing legal reply from 529 to 430. Scoresheet keeps the player’s selected position if it fits. Otherwise it takes the first match. The separate unseen exercise serves a different purpose.

I repeated the [king-move comparison](king-return/README.md) on two disjoint samples from September 2014 and September 2015. It changed 152 of 3,571 first return positions. It produced 95 more boards where some legal moves work and others fail, and 19 more first returns with an answer different from the original. For the 980 returning accounts below 1500 the latter gain was just one. That leaves a real candidate for testing. An only move can be hard to find, and easier-to-count choices do not establish what someone learns.

There is a shortcut in replay. Copy the actual defense if it used a piece other than the king. Otherwise answer “no such move.” This rule scored [1,258 of 1,606 and 1,464 of 1,872](escape-audit/README.md) when the first return had a recorded reply. Yet on 348 of 794 and 408 of 897 king moves another piece could have answered. The same game can prompt a productive question without giving us a clean test of learning.

**Which legal defense should a coach show?** In 1,101 positions with multiple ways to keep the king still, using Review's existing list reduced preventable Mistake or Blunder examples from [357 to seven](legal-cost/README.md) at the main search budget. The first version improved the words but could still put a losing move first in the replay. Showing one proof alongside the recorded game aligned the first button with the sentence. An independent tester then replayed a queen block and saw a new check with an explanation of the old one. The coach now checks the position at each step. In [these two endings](TRY.md#could-the-queen-block), blocking keeps the king still for one move. After the bishop takes the queen, the king must move. The pawn capture avoids both problems.

Timing matters too. In [a simulated month](cadence/README.md), doing two boards each evening used up both topics before either could yield a 48-hour test. The earlier scheduler gave **zero** later checks. Allowing a short run of related boards gave **ten** on the same schedule. With four boards per evening the result fell back to zero. We kept the delay and the smaller allowance. Counting next-day attempts as two-day tests would change the label without changing what happened.

## What the player can change

1. **At a decision**, ask why, play a move, or choose the actual expectation. Automatic replies are on in ordinary exploration. Turn them off to test both sides. A blind exercise must give the player time to commit.
2. **In the game**, test the expectation against legal replies. Ask a narrower question if necessary. Return to the same move and draft. A demonstration can correct an idea even if the player initially missed it.
3. **For another day**, save one question on this paired browser. Open Practice in an eligible Review. It checks that game for a replay. The later position in Learn is fresh within this saved record. Reopen an interrupted board as practice without overwriting the original visit.
4. **In Read the reply**, compare captures, try the escape, and optionally keep a record. After a missed check on another board, the next ordinary miss can offer a change of perspective. A successful independent check can keep the previous cue. Inspect the reason, change the hint, remove the source answer, or forget the record.

The two activities keep their own evidence. The saved question does not train an account-wide model. The hint rule compares a recent answer with its source. It cannot tell whether the player improved because of the hint. Keeping these records local also means a new browser cannot silently recover them. Existing desktop reviews, linked games, and explicit Coach requests have their own data paths. A browser shared by two people is a shared record.

There is a shortcut in the [two reserved examples per question](practice-pairs/README.md). Knowing whether a move exists on the first one predicts the opposite on the second in all eight possible orders. Half still require finding the right move. These pairs can teach a contrast. Treating both answers as independent evidence of retention would overstate what the record shows.

## What I would measure next

Use two related boards, keep a third unseen and reserve a naturally occurring opportunity in a later game. On a new board ask for a prediction **and** a move demonstrating it before any hint. Include a control where the attractive move really works. Score the player’s actual choices, the available time and whether help was requested. Keep non-returns visible in the denominator. On a real game, define a qualifying opportunity without looking at the move the player chose.

For players who consent, randomize the first offer of a marked square or a turn as the opponent within comparable opportunities. Keep overrides. Record the assigned offer and the help actually taken separately. Fix the delayed window and the scoring rule in advance. Compare invitation rates, unseen attempts, correct reasons, and later game decisions. Check both the cost of interrupting a game review and the chance a player comes back. The [teaching simulations](teaching-policy/README.md), [alternative trial designs](fair-tutor/README.md) and [learning research](references/README.md) explain why a before-and-after chart alone is inadequate.

For discovery, give an offline agent the bad cases. Ask it to find a counterexample, a cheaper solver, and an independent test on new games. Keep the search budget, eligibility rule and failed hypotheses. A proposed rule earns a place in play when the answers hold on both sides of the comparison. The [return match](lesson-ecology/README.md), [rival explanations](player-theory/README.md) and [counterplay trials](countertest/Results.md) leave several useful alternatives open.

[Reproduce the analyses](REPLAY.md) · [Data boundaries and licenses](BOUNDARIES.md) · [Software and interaction checkpoints](versions/README.md)
