# When should the Coach ask the engine?

**Keep the rules and move grades in the app. Give the language model one job that earns its cost.** Let it work out which comparison would answer the player's question, request evidence for that comparison and explain what changes. A tap on a specific move or a request for a legal reply can often skip that interpretation step.

The strongest reason to keep the corrections in [#151](https://github.com/inprealpha/OpenChessCoach/pull/151) is that they fix reproducible errors in what the app tells the Coach. The blinded comparison found **13 of 16 questions resolved on each build**, with the same three misses. It tested an early revision. The later corrections passed mechanical checks and have no new blind teaching score.

## One problem a move grade cannot solve

A player asks why taking a knight was graded Good when the very next move was mate. In [R1-03](data/questions.jsonl), Black has three legal replies to `Nf6+`. Every one allows `Qh7#`. Searching harder for a better reply on this board cannot answer where the player went wrong.

Here is one way to answer before showing the earlier move.

> “Good” compares the choices you had left. All three replies allow Qh7 mate. Go back to your bishop move. Can you block the queen’s diagonal from d3 to h7?

With the earlier position available, test `...g6 Nf6+ Bxf6`. The new pawn on g6 blocks that route. Offer the earlier attempt before revealing the move. Without a verified earlier board, say what can be proved now and ask to see the preceding turn.

The distinction travels poorly by pattern matching alone. Among 12 public puzzle positions with the same apparent pawn capture after `Nf6+`, eight allow the capture and mate after **every** defense. Two allow the capture without immediate mate after it. One has a pin and one leaves another check. The [board replay](boards.py) checks 32 defenses and 1,277 following moves. These deliberately selected puzzles say nothing about how often players ask this question.

## Four blinded comparisons

Separate GPT-6 Codex sessions answered authored English questions and judged anonymous replies against independent chess criteria. Each generating method produced one answer per question in a shared batch. One additional baseline copied notes directly. The judges were fresh sessions from the same model family. No players took part. Each count below requires a strict majority for resolution without a disqualifying error. The rubrics and tasks changed between rounds.

| Round | Question | Cases resolved | Decision |
|---|---|---|---|
| 1 | Does a checked contrast help? | Board 7/8, app brief 6/8, curated contrast 8/8, line tool 8/8, copied notes 7/8 | Make earlier positions and concrete alternatives available. The hand-picked contrast was a favorable reference. |
| 2 | Can an agent find the contrast? | Board 10/12, brief 10/12, line tool 12/12, structured inquiry 12/12 | Start with the simpler line tool. The richer method made 97 calls including inspections against 27, for the same majority score. |
| 3 | Does the model need every legal move? | App 14/16, short cue 16/16, cue plus counts 16/16, cue plus legal list 16/16 | The cue asked for a reply that could disprove the first explanation. Removing just two questions leaves all methods at 55/56 passing votes. |
| 4 | Does the proposed app change help on another set? | App 13/16, early revision 13/16 | Both missed a strategic explanation, part of a timing comparison and the piece left after an exchange. Fix the underlying facts. Keep teaching quality open. |

The full legal list earned 15 outright preferences in round 3. Twelve came from three questions. Of 64 ballots, 36 tied. On identical baseline requests, counts added 8.9% to the packet and tool bytes and the list added 22.2%, excluding instructions. A list can establish the absence of a legal move. It cannot tell us whether a pawn supports a square occupied by a friendly piece. Ask for that relation directly. [An independent search comparison](CASES.md#should-a-ranking-disagreement-trigger-deeper-search) also found 21 different first choices in 79 probes. Two search settings can disagree even when both moves draw.

In round 4 the app received 24 preferences, the revision 20, with 20 ties. Two starting boards repeated earlier rounds. Excluding both leaves **20 preferences apiece, 16 ties and 12/14 cases resolved apiece**. The revision used fewer words in aggregate, 493 against 611. No evidence here tells us which pace an ordinary player prefers.

## What to ship and what to test

| Player need | Cheapest useful response | Escalate when |
|---|---|---|
| “Can this pawn take?” | Check this specific origin, destination and resulting king safety locally. Show the blocking fact. | The player asks whether taking is a good idea. |
| “Why not the other capture?” | Compare the two legal branches on the same board. Keep grades and material attached to their exact positions. | The reply that would change the conclusion has no evaluation, or the evaluation is unstable. |
| “How could that be Good?” | Explain the comparison at this turn. Test the named threat against each defense if claiming it always works. | The useful alternative belongs to an earlier verified turn. |
| “Give me a hint.” | Hide the move, grade, arrows and solution. Ask a single question about what changed. | The player tries it or asks to see the answer. |

**How much can rules do alone?** A [retrospective prototype](CASES.md#what-can-the-board-settle-on-its-own) generated six local proofs and five short forcing demonstrations from these 52 questions. The operation was chosen by hand. Its eight later cases already earned all 32 passing votes with the baseline app. The opportunity here is avoiding unnecessary calls. Keep the exact source square available. On 1,071 possible capture requests, answering yes whenever *some* piece could take would give 73 false yeses.

For free text, a constrained action menu deserves a trial alongside visible choices. One isolated agent selected all 49 intended actions and declined all nine unsupported requests in a [58-question routing exercise](data/routes.jsonl). Frozen keywords matched 24/27 supported requests on a favorable set and 8/22 on a set designed to break them. The latter also accepted all four irrelevant requests. The exercise concerned one position. It priced neither a separate classification call nor errors on real questions. Keep direct choices available and test interpretation within an existing call first.

**Release the factual corrections. Defer a general planning language, a permanent full move list and extra calls on every turn.** A cheap cue is worth retesting with explicit evidence limits. An answer can be correct despite faulty evidence. Repeating a supplied fact faithfully can teach an error. [The case audit](CASES.md) shows both.

## What would change this recommendation?

First compare the intended hosted models on new games with several independent calls per question. Freeze versions, block related positions together, vary answer order and keep the same search budget. Include direct app responses and the current app as controls. Judge chess truth, support from the exact branch, usefulness and unwanted disclosure separately. Record actual provider tokens, retries, cache hits, searches, cost and median and tail time to a useful answer. The [hosted smoke run](https://github.com/inprealpha/OpenChessCoach/actions/runs/49250937787) at `543d78d` checks that a real Coach call works. The final offline replay here used the later `5a4046a`. The hosted run supplies no comparative score and does not cover those later changes.

Then randomize consenting learners to direct controls or the same controls plus the cheap guided comparison. Test the **first unaided choice days later**, on unseen matched boards where the idea works and where it fails. Keep hints, immediate retries and later game opportunities separate. Count withdrawals and missing follow-up by group. A nicer explanation earns a larger role if players carry the distinction into new decisions at an acceptable cost.

[Methods, costs and replay commands](METHODS.md) · [Case audit](CASES.md) · [Votes, work and timing](COSTS.md) · [All replies](data/replies.jsonl) · [All ratings](data/ratings.csv) · [Recalculate scores](scores.py)
