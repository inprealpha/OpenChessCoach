# What did you expect them to do?

**An OpenChessCoach field study · December 2026**

A bishop checks on f7. “I thought the king had to take.” The usual review can show a better move. A coach has a more useful opportunity. Ask the player to turn the board around and find a single counterexample.

In the Italian Game in [Scoresheet](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/1?view=score), try **11…Rxf7**. The rook takes the bishop and the king stays on g8. In the [second game](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/2?view=score), try the same idea after **3.Bxf7+**. The king really does have to move. **Ke7** gets out of check. **Kxf7** also takes the bishop. Three questions that sound almost the same now have different answers.

| What did the player mean? | Italian Game, move 11 | Bishop’s Opening, move 3 |
|---|---|---|
| Can another piece take the bishop? | Yes, the rook | No |
| Can the king stay where it is? | Yes, play Rxf7 | No |
| Is Kxf7 the only legal move? | No | No, Ke7 is legal too |

A repeated check is a poor diagnosis. **The question the player chose is worth remembering.** A game can show when to ask it again. An unfamiliar position on another day can show whether the player can answer it independently.

[Try ten positions](exhibits/Questions.pgn) · [Compare the answers](exhibits/Answers.pgn) · [Read the illustrated guide](exhibits/README.md) · [Browse by research question](INDEX.md) · [Design checkpoints](versions/README.md)

## What changed our minds

| Decision | Test | Consequence for the coach |
|---|---|---|
| Spend a few forecasts on choosing a turn | In [1,280 clocked games](selection/clocked/README.md), two selectors spent 4,836 local forecasts each. They found **745 vs 681** recorded errors. The paired 95% interval for the difference was +45 to +84. | When a listed move is already an error, give half weight to the human probability on moves outside the search list. Use the result to order practice. An unseen move has no grade until it is checked. |
| Compare with a simple memory | On [87,963 first April visits](longitudinal/README.md), weighting a player’s past choices improved average log loss by 0.1835 bits per move. Top-choice matches rose from 42.82% to 49.31%. Only 25,192 visits had a March answer at that key. On those, reusing the most frequent personal move scored **16,891** versus **17,043** for the count forecast. | Most of the extra correct guesses came from a lookup. With one prior answer the more complex rule lost eight hits. Keep the count baseline. Require a new benefit before buying more inference. |
| Test the actual selection decision | [A second study](memory-lab/maia.md) counted errors in 3,600 exercise slots. An importer correction changed the estimated benefit of personalization from +9 to −16 errors. Both intervals include zero. | Better prediction can choose the same exercise, or a worse one. Compare selected turns with the strongest cheap alternative, including skipped opportunities. |
| Let a different reply change the lesson | [An opening warning](real-fork-audit/README.md) fired its strict test just 26 times in 154 selected comparisons. In 103 the repeated move was sound on both boards. One opening pattern supplied 73 of the selections. Only 21 qualified at all three search budgets. | Offer the two boards and the chance to try the move. Drop the accusation that the player is repeating a mistake. |
| Test what an answer proves | [An independent solver](transfer/revisions.md) passed 65 of 144 historical exercises without seeing the proposed plan. With tighter grading, the same proposals still passed 60. Under [equal teaching effects](trace-skeptic/README.md), four binary results give an apparent 50-point winner in ten of sixteen patterns. | Check the reason, include cases where both choices work or neither does, and count help separately. A handful of outcomes cannot identify a player’s best teaching method. |

The first row predicts where to look using information from before the player’s turn. The judge checks what actually happened in the completed game. **None of these studies measured a causal improvement in a human player’s chess.** The archive reuses some public positions. The [source map](PROVENANCE.md) and the [denominator check](check_denominators.py) separate game, account, visit, search, and exercise counts. In the April study 378 full position keys represent 343 boards under the chess-equivalence rule described there.

## How to divide the work

| System | Give it this job | Check its limits |
|---|---|---|
| Legal move generator | Decide whether a reply exists. Verify every move, a refutation and any claim of “only.” | A legal escape may lose a bishop. Explain that distinction where the player can try it. |
| Stockfish | Compare strength, find forcing replies and look for a tactical reason to retract an inviting suggestion. | Finite search can change its mind. A move might lead its alternatives because every choice loses. |
| Maia | Estimate plausible choices at an appropriate playing strength. Spend forecasts on turns where the ranking can change. | A population estimate cannot say what this particular player intended. Keep the recorded reply, the likely reply and the strongest reply distinct. |
| Language model | When invited, turn the player’s own question into a testable claim, or ask for a missing comparison. | Only offer a supported question. Let the player change or decline it. Keep direct board play available with the model offline. |
| Personal record | Remember an explicit question, the first attempt, help, the position shown and elapsed time. | A replay, a request for help, an interrupted visit and a new unaided answer carry different evidence. Let the player see and remove the record. |

A strong disagreeing move is useful in two directions. When Maia expects a natural reply that fails, show the refutation and let the player defend against it. When a surprising alternative is sound, let the player keep the idea. When all replies lose, look earlier for a decision the player could change. In [one worked example](coach/README.md) every legal reply to Nf6+ allows Qh7#. The useful question is where the queen’s diagonal could have been blocked.

The [blinded comparisons](coach/COSTS.md) gave no basis for sending every position to a larger model. On the fourth set, the app and the revised coach each passed 13 of 16 cases. Two model contexts matched all 18 authored [question-routing examples](personal-protocol/README.md), compared with 14 for keywords. They saw the same worksheet. This is a small diagnostic for choosing a question.

For the selected exercise, verify the cheap facts first. Reuse stored analysis. Search a competing line only when it could change the displayed lesson. When expensive claims remain unstable, narrow the wording. The practical cost is front-loaded. In [eight process starts](selection/offer/README.md), the first local Maia request during a new Review took 839 ms at the median. The next took 40 ms. A warm four-forecast offer took 196 ms and reopening a saved turn took 3.6 ms across 32 trials. These are historical measurements on one host. [Browser probes](worker-cost/README.md) also show why a reproducible experiment needs controlled search state. The [earlier January test](selection/january/README.md) recovered 36 of a 37-error gain at the lower call count.

## Can a personal question come back?

A personal memory system can get the wrong question in front of the right person. In [90 constructed probes](goal-recall/README.md), a Goal about king captures went missing after a bishop check. It came back after quiet 1.e4 because the opening name contained “King’s”. Searching for more words found 11 of 25 wanted Goals and also included 52 of 65 unwanted ones. A more specific rule fitted to these probes found 13 and avoided all 65. We rejected the special case. A question chosen by the player is both more precise and easier to correct.

I replayed [six games for each of 1,227 public accounts](real-returns/README.md). In game one, 827 could ask whether the king had to move. In the next five games 820 had another chance to ask and 573 encountered the opposite answer at least once. But only 454 of the 827 even reached another UTC date within those games. Of all 2,048 accounts sampled, including those with short histories, 1,306 had the initial opportunity and 1,074 had another. These are opportunities, with no evidence that anyone would take them.

A selector can inflate a number by choosing easy boards. In 56 of those 820 first returns, any legal move kept the king still. [Preferring at least two legal moves including a king move](real-returns/KING.md) reduced that to 22, while cutting first contrasts from 322 to 312. Preferring the fewest choices increased first contrasts to 385 and reduced positions with both a working and a failing legal reply from 529 to 430. Scoresheet keeps the player’s selected position if it fits. Otherwise it takes the first match. The separate unseen exercise serves a different purpose.

Timing matters too. In [a simulated month](cadence/README.md), doing two boards each evening used up both topics before either could yield a 48-hour test. The earlier scheduler gave **zero** later checks. Allowing a short run of related boards gave **ten** on the same schedule. With four boards per evening the result fell back to zero. We kept the delay and the smaller allowance. Counting next-day attempts as two-day tests would change the label without changing what happened.

## What the player can change

1. **At a decision**, ask why, play a move, or choose the actual expectation. Automatic replies are on in ordinary exploration. Turn them off to test both sides. A blind exercise must give the player time to commit.
2. **In the game**, test the expectation against legal replies. Ask a narrower question if necessary. Return to the same move and draft. A demonstration can correct an idea even if the player initially missed it.
3. **For another day**, save one question on this paired browser. A matching later game offers a replay. The separate fresh-board path protects the first exposure. Reopen an interrupted board as practice without overwriting the original visit.
4. **In Read the reply**, compare captures, try the escape, and optionally keep a record. After a missed check on another board, the next ordinary miss can offer a change of perspective. A successful independent check can keep the previous cue. Inspect the reason, change the hint, remove the source answer, or forget the record.

The two activities keep their own evidence. The saved question does not train an account-wide model. The hint rule compares a recent answer with its source. It cannot tell whether the player improved because of the hint. Keeping these records local also means a new browser cannot silently recover them. Existing desktop reviews, linked games, and explicit Coach requests have their own data paths. A browser shared by two people is a shared record.

## What I would measure next

Use two related boards, keep a third unseen and reserve a naturally occurring opportunity in a later game. On a new board ask for a prediction **and** a move demonstrating it before any hint. Include a control where the attractive move really works. Score the player’s actual choices, the available time and whether help was requested. Keep non-returns visible in the denominator. On a real game, define a qualifying opportunity without looking at the move the player chose.

For players who consent, randomize the first offer of a marked square or a turn as the opponent within comparable opportunities. Keep overrides. Record the assigned offer and the help actually taken separately. Fix the delayed window and the scoring rule in advance. Compare invitation rates, unseen attempts, correct reasons, and later game decisions. Check both the cost of interrupting a game review and the chance a player comes back. The [teaching simulations](teaching-policy/README.md), [alternative trial designs](fair-tutor/README.md) and [learning research](references/README.md) explain why a before-and-after chart alone is inadequate.

For discovery, give an offline agent the bad cases. Ask it to find a counterexample, a cheaper solver, and an independent test on new games. Keep the search budget, eligibility rule and failed hypotheses. A proposed rule earns a place in play when the answers hold on both sides of the comparison. The [return match](lesson-ecology/README.md), [rival explanations](player-theory/README.md) and [counterplay trials](countertest/Results.md) leave several useful alternatives open.

[Reproduce the analyses](REPLAY.md) · [Data boundaries and licenses](BOUNDARIES.md) · [Software and interaction checkpoints](versions/README.md)
