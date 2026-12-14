# What the archive can answer

## A minimal test of an individual preference

Suppose a player answered one opponent move with e3. That action might express a stable preference. It might also be a forced recapture plan that will disappear on another board. One useful question leaves several reasonable choices available and varies just the opponent’s last move.

Use one completed game A. Take the exact opening sequence just before the opponent's last move as the common starting point. Generate the most likely different opponent move among Maia's top five, with at least 5% probability, omitting checks. Call this alternative Q. A previously recorded answer at Q can fill the slot without an interaction.

For a legal move `m` on the current board, let `M(m)` be Maia's probability. Use at most one uncued answer from each of two different opponent moves at this exact starting point.

```text
weight(m) = M(m)^(5/6) × 3^(number of earlier answers with this same UCI move)
P(m)      = weight(m) / sum of weights of all legal moves
```

UCI uses origin and destination squares, plus the promoted piece when relevant. The probability is recomputed over the legal moves of each new board. The model never gives an illegal move any mass. It makes no claim that a move retains its tactical meaning when the opponent has changed the position.

At Q, compute P using only the first game. If the largest P is at most 50%, let the person play any legal move without hints. Otherwise keep the first observation and skip the question. Use P on a later alternative C as a forecast of what this person might choose. Store a separate record of what happened when they played on.

**The engine determines eligibility for a recommendation.** Maia and individual answers only rank eligible candidates. Distinguish forecasting a risky habit from teaching a move.

## January exploration

The public archive yielded 87,952 blitz or classical games in the sample. Within each account, sort by UTC start time. At each position after 4 through 10 half-moves, keep the first answer to each distinct opponent move following the same exact prior sequence. Repeated replies at that sequence do not become additional tests. Different move orders reaching the same board remain separate.

There were 7,049 account and opening combinations with at least four distinct opponent moves. Restricting to opening sequences represented by eight or more such accounts left 4,145 combinations at 139 starting points. This uses future recurrence to define support. It favors frequent openings and active players. The separate exposure check below uses a fixed early window.

Split by account, using every fifth internal first-appearance index for development. The 768 development cases came from 230 accounts. The other 3,377 cases came from 969 other accounts. The model sees the account’s early answers during prediction. Shared parameters were tuned on disjoint accounts. Archived account names were used only for grouping in memory.

For a first comparison, let the earliest response be known. Of the next two distinct opponent moves, select one to supply a question. Predict the response to the fourth distinct move, which the selector never sees. This gives every selector a usable answer. It also gives them access to which two variations occurred, an advantage unavailable when generating a brand-new question. The February test removes that advantage.

The simple model tuned temperature and a per-match multiplier on development log loss, with the more common alternative as the question. It selected 1.2 and 3. The power in the formula above is the reciprocal temperature. Both the learner and opponent were set to a reference rating of 1,600. The ONNX model reads up to eight positions including the current one, each oriented to its own side to move. The earliest available position fills any missing history.

| Forecast on the fourth distinct variation | Top choice matched | Log loss, bits |
|---|---:|---:|
| Population Maia | 41.90% | 2.524 |
| Original answer | 47.08% | 2.369 |
| Original plus next chronological answer | 49.51% | 2.295 |
| Original plus more common alternative | 49.22% | 2.293 |
| Original plus higher entropy alternative | 49.60% | 2.278 |
| Original plus information-selected alternative | 49.90% | 2.277 |
| Original plus both alternatives | 50.52% | 2.278 |

The more common alternative added 2.13 percentage points over the original alone, with a 95% account-bootstrap interval of 1.02 to 3.30. Giving Maia both actual ratings on the future board left the same 2.13-point difference. The absolute top-choice scores in that check were 42.32% with Maia, 47.47% with the original and 49.60% with the extra observation.

### A more expensive question selector

The alternative Bayesian selector assumed either no preferred move or one default move at this starting point. Candidate defaults were drawn from Maia's likely responses to the top five opponent moves. Under a given default, the model boosted that move's probability when legal, then renormalized. Development selected a 10% prior on no preference, a 12-fold default weight and a temperature of 1.2. An actual answer updates the distribution of defaults by Bayes' rule.

For each possible question, calculate the mutual information between the learner's answer there and their answer in another variation, using that posterior. Average across likely opponent moves excluding the known variation and the question. Choose the question with the higher expected information. Hold the simple forecast rule fixed when comparing selectors.

The gain over asking the common alternative was 0.68 percentage points, with an interval of −0.27 to 1.61. The log-loss difference was −0.015 bits, with an interval of −0.035 to 0.003. A separate selector optimizing the chance that an answer changed a future engine-approved preference produced 43 improved matches and 44 lost matches in the 1,870 near-even cases. There is little support here for paying for elaborate selection.

### Checking for an account-specific signal

Match two accounts with starting ratings within 100 points, the same original board and move, the same selected question and the same unseen test board. Allow each account into just one pair. There were 136 disjoint pairs, including 93 in which the answers differed. Exchanging the two answers worsened log loss by 0.134 bits on average, with a pair-bootstrap interval of 0.047 to 0.233. The difference in top-choice agreement was less certain.

Finally, generate Q using only the original game. In 2,080 of the 3,377 cases, the archive contained an answer to that exact question before the fourth variation. In this narrower sample the answer improved log loss by 0.066 bits and top-choice agreement by 1.83 points. The January analysis suggested that the largest benefit came when the learner's answer was hard to predict. We fixed a simple 50% rule before the February test.

For descriptive context, rerunning the later 50% rule within the January test accounts gave 1,202 cases where Q was exactly the next distinct reply, from 597 accounts. The rule used 753 additional answers and improved log loss over uniform questions at the same expected budget by 0.0342 bits. This January subset helped shape the study and is not independent replication.

## February replication

The [dated analysis plan](replication-plan.md) describes the rule fixed before inspecting February outcomes. It is an internal analysis record without an external timestamp or registration.

Use the January list of 139 opening sequences. Take three distinct opponent moves in chronological order, A, B and C. Generate Q from A alone. Score a case only when the next distinct opponent move B equals Q. The player’s real answer to B stands in for the answer that a practice question might elicit. Test the prediction at C. No second candidate list is visible at question selection time.

The primary February group excluded all 1,199 accounts contributing to the January development or test samples. It had 3,080 eligible cases from 996 accounts. The generated reply matched the next distinct reply in 1,182 cases from 606 accounts. Across all 3,080 cases the rule would have asked 1,888 times. Among the 1,182 supported cases it would have asked 708 times. Only the latter sample has the information needed to test the added answer.

The stricter group absent from every January game had 778 supported cases from 388 accounts. The selective rule saved 0.0377 bits versus uniform questions at the same expected budget, with an interval of 0.0174 to 0.0573 bits. Including returning accounts gave 2,867 supported cases from 1,229 accounts, with a saving of 0.0348 bits. These groups overlap.

The comparison against uniform asking uses its exact expected result at the observed fraction of questions. In each February resample of accounts, the comparator is assigned the same expected fraction as the selective rule. The common question itself is fixed. Both methods use the same predictor after receiving an answer.

### Comparing with another answer on the same board

In a secondary analysis, find all supported cases with a second encounter with A before C. Keep the latest such repeat. Compare A and B with A and its repeat, using exactly the same formula for both pairs. Also try counting identical repeated actions only once. The archive supplies both answers, so either forecast is available on the same unseen board.

Among 433 cases from 293 February accounts outside the January sample, A and B scored 2.249 bits. Counting both answers on the same board scored 2.375. Counting identical repeat answers once scored 2.332. The latter contrast favored A and B by 0.083 bits, with an interval of 0.017 to 0.148. In 289 cases the repeat of A was more recent than B. The corresponding difference in that subset was 0.103 bits, with an interval of 0.017 to 0.184. This comparison still selects active accounts that encountered all the necessary variations.

## How the engine screen works

For each distinct opening position, Stockfish 17.1 ran one fresh search at 24,000 nodes for six variations and another at 90,000 nodes for all legal moves. Scores are in centipawns from the learner's side. Both searches used one thread, a 16 MiB hash and a fresh game state. The searches share an engine and can share errors.

* For the main screen, the player must be out of check and the best evaluation in each search must lie between −75 and +100 cp.
* A candidate must appear in both searches, be no more than 35 cp below the best score in each, and score at least −75 cp in both. Comparing preferences requires at least two such candidates.
* A separate warning label identifies a move at least 100 cp below the best all-moves score that was either absent from the six-move search or trailed by at least 75 cp there. Between the two groups many moves remain unclassified.
* No move receives credit because another person might overlook a refutation. A missing candidate or a disagreement can justify abstention. Shallow search can also exclude good moves. Recheck consequential decisions more deeply against best defense.

At 1,870 January test boards with a genuine choice under that screen, agreement with the recorded move rose from 36.20% for population Maia to 39.09% using the original answer, then 41.12% using the original plus common alternative. The extra observation changed 174 selections. The player's actual move matched the new ranking in 78 of them and the old ranking in 40. A move outside the eligible set counts as a miss.

On 2,382 near-even January boards before requiring two eligible candidates, the unrestricted most likely personalized move triggered the warning label 69 times, versus 16 under population Maia. Both methods captured 82 of the 122 actual warning moves when prioritizing the highest-risk fifth of positions. The extra preference signal did not improve this broad error screen.

## How much machinery did the question need?

These secondary checks used the 1,182 February cases from accounts outside the January analysis. At a budget of 708 questions, rank the alternatives by population Maia's lowest maximum probability or by highest entropy. Ties at the budget boundary receive fractional weight. Hold the predictor after the answer fixed.

The personal rule reduced log loss by 0.0187 bits versus the low-maximum selector, with an interval from −0.0003 to +0.0381 bits of savings. The interval includes zero. Savings versus the entropy selector were 0.0253 bits, with an interval of 0.0052 to 0.0455. These exploratory rankings use a fixed observed budget. They provide less evidence for a special personal selector than the comparison against uniform asking alone might suggest.

One stricter version also required the question board itself to be near even, out of check and to have at least two eligible answers. It would have asked 578 times. It improved top-choice agreement on C by 2.54 points over A alone, with an interval of 1.10 to 3.98. That is a reasonable way to keep a preference exercise from turning into a forced response. It was explored after the main test.

### A simpler ranking after an answer

The full engine bank covered 1,154 of the 1,182 future boards. Of these, 796 met the score and check limits and 592 offered at least two eligible actions. In 387 cases, the actual move belonged to that eligible set. The main agreement calculation includes all 592.

With exactly the same question decisions, try the most recent observed answer if it passes both screens on the future board. If it fails, try the earlier answer. If neither passes, use the highest-ranked eligible Maia move. This simple rule matched **43.75%**, versus 43.24% for ranking with the probability formula. The latter minus the simple rule was −0.51 points, with an interval of −2.47 to +1.61. In the wider February set including returning accounts, the corresponding rates were 42.86% and 42.72%. Holding this simpler ranking fixed, the selective question improved agreement from 40.71% with A alone to 43.75%, a difference of 3.04 points with an interval of 0.85 to 5.15. The ranking changed on 71 boards. The recorded move matched the new choice 30 times and the original choice 12 times. A probability distribution is useful for deciding whether to ask. The one-move shortlist can be simpler.

### Did a preferred move lead to a better next turn?

Across the full February set, the archive supplied 5,716 further learner decisions after the question and future positions. These involved 3,536 distinct positions and 4,454 distinct recorded actions. Use the opponent's actual reply. A fresh 24,000-node two-variation search supplies a reference. Compare a different observed move directly with that reference at 18,000 nodes. Recheck drops of 75 cp or more at 80,000 nodes. Count a large error only for a drop of at least 100 cp in both focused comparisons. This conservative shortcut can miss errors when the initial reference is weak.

In the primary February group, 672 question boards were ordinary, had an eligible first move actually played, and supplied a further learner turn. There were 22 confirmed large errors on the next move. A defensible start did not guarantee follow-through.

At C, among the 387 records with an eligible move actually played, the probability ranking with selective questions matched 256. Their next-turn error count was 11 of 256. In the other group a further turn was recorded in 130 of 131 games, with eight errors. The difference was −1.86 percentage points, with an interval of −7.06 to +2.71. The two groups won 125 of 256 and 69 of 131 games, respectively. The win difference was −3.84 points, with an interval of −14.62 to +7.22. Neither comparison shows a reliable benefit from a predicted preference. These are observational groups with different players and lines.

## What happened in actual games

The outcome comparison is exploratory and separate from the forecast replication. Start with ordinary near-even boards from the January position bank. Require both a screened choice and a move with Maia probability of at least 5% that triggers the warning label. This yielded 176 candidate boards.

Recheck the board at 240,000 nodes with five variations. Require a previously screened choice to remain within 35 cp of the best and no worse than −75 cp, and the board to remain between −75 and +100 cp at best play. Compare each tempting move directly to that search's best move at 120,000 nodes. Retain moves still at least 100 cp worse. There were 96 qualifying positions in the half-move range studied.

Search the 92,448 February blitz and classical games. Stop at the first eligible board in each game, regardless of its outcome or the action chosen there. Of 7,035 games reaching one, 701 took a verified risky move, 2,985 took a screened move and 3,349 chose something else. This definition selects for positions containing a plausible inaccuracy. It does not estimate how often such errors occur in general.

Match one game of each type at the same exact position and speed category. Require ratings of the focal accounts to differ by at most 100 points, and ratings of the two opponents also to differ by at most 100. Require different opponents. Process risky decisions in chronological order and use the closest available match by summed absolute rating difference, breaking ties by time proximity in the game list. Each focal account enters one pair at most. Opponents can recur.

| Comparison | Pairs | Screened choice W / D / L | Risky choice W / D / L | Win difference, percentage points |
|---|---:|---:|---:|---:|
| Different focal accounts | 215 | 88 / 9 / 118 | 90 / 3 / 122 | −0.93 [−10.23, +8.37] |
| Same focal account in both games | 29 | 14 / 0 / 15 | 9 / 1 / 19 | +17.24 [−6.98, +41.38] |

The first comparison covered 36 positions. Average absolute rating differences were 31 for the focal accounts and 29 for their opponents. Counting a draw as half a point, the average score difference was +0.47 percentage points, with an interval of −8.60 to +9.53. The same-account comparison was sparse. The two analyses can overlap. The estimates remain compatible with meaningful benefit or harm. Neither result identifies the causal effect of choosing the move or being taught it.

### Did the opponent take the opportunity?

Turn the board around after the 701 risky decisions above. There were 699 actual responses at 73 positions. Run a fresh 90,000-node search with four variations from the responding side. Compare each different observed action with that search's strongest move in a 50,000-node two-move search.

A response counts as close when it is in the four searched lines and within 35 cp of the best in both checks. A response counts as a missed opportunity when it loses at least 75 cp in the focused comparison and is either absent from the four lines or trails by at least 75 cp there. Other responses stay unclassified.

Among the 688 replies where the responder began at least 75 cp ahead in the first search, 435 were close, 197 missed at least 75 cp and 56 were intermediate or uncertain. The missed share was **28.6%**, with a 95% interval of 24.8% to 32.7% clustered by the 432 responding accounts. It measures a drop in evaluation. A player can still be ahead afterward.

Applying the same game-matching procedure to close and missed replies left just 47 pairs. The side finding a close response won 26 and the side missing the chance won 21, a difference of 10.64 points with an interval of −10.64 to +31.91. The interval is too wide to establish a win advantage. The more direct coaching target is to find a sound response when a natural opponent choice creates an opportunity.

One position recurred through different move orders. The [four-route audit](TRANSPOSE.md) includes all occurrences of those routes, including a fourth route omitted by the first-opportunity filter. That follow-up was motivated by the observed outcomes and is exploratory.

## How to use an answer in practice

The forecast is over all legal moves. Apply the engine filter after computing it. Removing risky moves earlier would hide precisely the habits the coach might need to test.

* When two ordinary plans are close, ask an uncued question and use the answer to choose which plan to try first. Test a further turn. Record separately whether the learner chose the move and whether they maintained the position after the reply.
* When the forecast is concentrated on a move the engine rejects, start with the board where that move fails. Let the player experience the reply, then reopen the board and try another move. An earlier repeated habit is a reason to check this branch.
* If a move was prompted, keep that assisted attempt out of the uncued preference count. When an exact question has already been answered in a real game, reuse the recorded answer. A short note can distinguish an initial observation, a second uncued choice and a tested continuation.
* Ask the language model for one explanation tied to the changed square or line after the attempt. Supply the verified move, the opponent's legal reply and the alternative. If the explanation cannot be checked, show the two lines directly.

The reweighting formula was tested on exact early opening sequences. A similar board later in the game can still make a useful exercise. Generalizing the learned odds to other structures, endgames or a global player type was outside the test.

## Interaction cost

A local timing check used 139 starting positions and a previously available answer to the first-ranked opponent move. It generated the highest-probability qualifying alternative and evaluated the learner's reply distribution. Each warm question included board reconstruction, two Maia calls and the arithmetic. The engine measurements used the first 48 generated positions with an already running engine.

| Work in a shared, low-priority single-CPU session | Median | 95th percentile |
|---|---:|---:|
| Two model calls and question choice, CPU time | 16.0 ms | 20.1 ms |
| Same work, elapsed time | 89.7 ms | 743.6 ms |
| Reweight cached legal probabilities, elapsed time | 0.006 ms | 0.033 ms |
| Both Stockfish screens, elapsed time | 817 ms | 3,066 ms |

The single model startup took 2.17 seconds. Cached arithmetic was timed in batches of 100 to reduce timer noise. The host had competing work. This measures a local Python implementation and excludes rendering, network requests and explanation generation. Prepare the probabilities and engine checks after the game. A submitted answer can update the preference immediately, while a recommendation waits for the checks.

## Reading the uncertainty

Log loss is the average negative base-2 logarithm of the probability assigned to the actual move. A confident miss costs more than an uncertain one. Top-choice agreement records whether the single highest-ranked move was played. Neither estimates a win probability.

Reported intervals use percentile resampling of accounts, preserving all qualifying cases from each sampled account. The main checks use 4,000 replicates. Some secondary checks use 2,500 or 3,000. Pair controls resample pairs. The same openings recur across accounts, and the same game can supply positions at multiple turns. These intervals do not measure uncertainty across new openings, eras or engines. The many secondary analyses were exploratory.

This work observes natural play in two months of 2013. Time pressure, memory of an ended game, access to hints and willingness to experiment can change a practice answer. The model's own historical training may overlap with the archive. Account matching cannot verify human identity or rule out automation. The findings apply most directly to repeated early opening decisions. A causal test requires actual assignment to coaching.
