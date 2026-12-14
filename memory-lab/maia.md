# Does player history add anything to deployed Maia?

In the original test, almost all extra correct first choices came from opening decisions. On 26,361 previously unseen boards, the personalized forecast gained 269 correct top moves in total. The player’s fourth move contributed **243 more**, their eighth contributed 40 more and their fourteenth contributed 14 fewer. Those are raw decision counts. The primary comparisons below give each account equal weight.

**The exercise result was much weaker.** Personalization changed nearly a third of all three-position lists. Across 3,600 slots it found nine more moves above the study’s error threshold in the original sample and 16 fewer in the corrected sample. Both uncertainty intervals include zero. Use the player’s earlier openings to offer rehearsal. Keep ordinary review based on the position, the decision and the player’s current question.

## The test

We used Maia-3 5M from the pinned application checkout with both pregame ratings and the complete move prefix. Its encoder sees the last eight boards with the same padding and orientation as the application. A faster native CPU implementation matched the deployed TypeScript legal support and top choice on all 48 synthetic parity boards. Over 1,467 legal choices the largest probability difference was 0.00000238.

A separate April 2015 sample of 39,472 games supplied a simple empirical board, rating and speed prior. From the May and June samples, 1,200 distinct accounts contributed **25,800 May games and 9,600 June games**. Each account supplied one color, 12–24 earlier games and eight later games. The sample required ratings from 1,100 to 1,999 for the focal player, estimated clocks of 180–1,799 seconds and games lasting 28 plies or more. The account was the unit of comparison. These are active survivors from historical public archives.

The model used only retained May decisions for personalization. Each June forecast was made before the player’s fourth, eighth or fourteenth move. A primary root was new if the same board with matching mover, castling rights and legal en passant had not appeared at an earlier retained own turn through move 14 in May or June. An earlier June occurrence can move a case into the repeat group, but cannot update the forecast. Of 28,800 possible test decisions, 65 had fewer than two legal moves, 2,374 were repeats and 26,361 were new. This is a forward test of the added history. It cannot establish that the external model never saw the games in pretraining.

## How the adjustment works

For each legal move, count how many times the player chose it on the same color and own turn in May. Call that **O**. Sum the original model’s probabilities of that move over the same historical boards. Call that **E**. A move that was illegal on a past board contributes zero. For instance, a position where the b1 knight had already moved adds no expected plays of b1–c3 unless another piece could legally make that move. On the current board multiply each Maia probability by `(O + 1) / (E + 1)`, then normalize over legal moves. Historical expectations are versioned with the model that produced them.

| New-board forecast | Top choice | Bits lost | Brier | Calibration gap |
|---|---:|---:|---:|---:|
| Board, rating and speed prior | 18.21% | 4.956 | 0.9115 | 3.32 pp |
| Maia-3 | 51.73% | 2.106 | 0.6171 | 0.43 pp |
| Maia plus raw personal move counts | 41.40% | 2.804 | 0.7578 | 6.72 pp |
| Maia adjusted using the empirical prior for E | 52.04% | 2.078 | 0.6131 | 2.26 pp |
| Maia adjusted using its own historical E | **52.78%** | **2.057** | **0.6067** | 0.54 pp |
| Same adjustment damped and clipped | 52.64% | 2.068 | 0.6084 | 0.70 pp |
| Adjustment from another matched player | 50.57% | 2.149 | 0.6281 | 1.94 pp |

Top choice, log loss and multiclass Brier are means of each account’s score. Lower loss is better. The Brier score sums squared probability errors over all legal moves. Calibration is an opportunity-weighted ten-bin gap between predicted confidence in the top move and how often it was played. It can worsen even while the full distribution improves.

The primary result is **0.04944 bits saved per new decision**, averaged equally over accounts. The paired 95% interval was 0.04246–0.05642. In geometric-mean terms the observed move received about 3.5% more probability. Log score improved for 786 accounts and worsened for 414. The top-choice gain was 1.05 percentage points, with a 95% interval of 0.70–1.41. The median top-choice gain per account was zero. No result identifies the learner’s reasoning or preferred instruction.

### When it helped

| New decisions by own turn | Decisions | Maia top choice | Adjusted | Bits saved, 95% interval |
|---|---:|---:|---:|---:|
| 4 | 7,333 | 48.63% | 52.22% | 0.1609 [0.1396, 0.1821] |
| 8 | 9,470 | 52.46% | 52.90% | 0.0266 [0.0177, 0.0355] |
| 14 | 9,558 | 53.61% | 53.46% | −0.0037 [−0.0083, 0.0008] |

At turn eight, the full distribution improved but the top-choice interval included zero. At turn fourteen the Brier score also worsened slightly. The trial tested only these three checkpoints. It cannot establish an exact cutoff elsewhere in a game.

The 14,464 new boards with **an initial four-ply sequence absent from the May record** still showed 0.0474 bits saved. This excludes literal prefix repetition. It cannot exclude familiar structures, repeated opponents, opening repertoires or clock habits.

In 1,963 decisions on boards actually seen in May, retrieving the last matching choice was especially effective. Mixing 65% last move with 35% Maia reached 70.95% top-choice accuracy, compared with 49.25% for Maia and 65.81% for personal adjustment. The last-move mixture’s calibration gap was 5.74 points versus 1.88 for Maia. The coach can cite the historical move without showing an exact likelihood.

A [post hoc rehearsal test](rehearsal.md) compares exact-board count smoothing with the last move. It also examines a sequential mixture that limits the cumulative cost of a poor personal forecast.

### Controls and confounding

The matched player shared the same color and usually the same dominant speed. The average difference in training ratings was 2.95 points. The paired matched-group contrast favored the learner’s own history by 0.09192 bits. **The practical gain is only 0.04944 bits.** The mismatch itself cost 0.04248 bits against plain Maia. A different player’s history is a useful contamination control. It does not represent the product without personalization.

The 321 accounts with 12–19 retained games gained 0.03188 bits and the 879 with 20–24 gained 0.05585. These are different sets of accounts. The comparison cannot identify a minimum sample size or isolate the value of adding one game. The original study also excluded prefixes that the strict SAN parser rejected. An audit below examines that selection effect.

## Three positions from eight games

For each new position, consider the union of the top two moves under five policies. Use the same candidate list for everyone. A shallow Stockfish 17.1 search estimates a loss for each candidate on a 0–1 scale. This is a logistic conversion of the engine evaluation. Its units are a proxy for winning chances. A difference of 0.05 need not represent five percentage points of actual human winning probability.

Give each candidate with at least 0.05 loss a score equal to its forecast probability times its loss. Add these scores for the position. A move outside the menu contributes zero. The menu of 81,055 candidate moves covered an average of 75.4% of Maia’s probability and 77.2% of the adjusted forecast. The unadjusted comparator also benefits from access to the common menu. A selector using only its own top two moves could behave differently.

Among 17,490 positive-risk positions in 9,059 games, choose the three highest-risk positions from distinct games for each account. The uniform comparison chooses three eligible games and one eligible position in each. Every account had enough games. The selector receives no recorded reply to the decision under consideration. Later positions still depend on how the game unfolded. Once the lists were fixed, fresh 40,000-node searches scored the actual move at each of the 8,568 distinct positions selected by any policy.

| Policy | Mean loss in chosen slots | Loss ≥ 0.05 | Loss ≥ 0.10 | Lists changed vs Maia | Replaced slots |
|---|---:|---:|---:|---:|---:|
| Uniform eligible sample | 0.04325 | 29.11% | 13.64% | 1,194 | 2,774 |
| Maia | 0.08706 | 53.81% | 32.81% | 0 | 0 |
| Maia plus raw counts | 0.05950 | 32.64% | 20.61% | 1,156 | 2,314 |
| Empirical E adjustment | 0.08669 | 53.67% | 32.58% | 434 | 461 |
| Maia E adjustment | 0.08740 | 54.06% | 32.97% | 363 | 386 |
| Damped adjustment | 0.08730 | 53.86% | 32.83% | 193 | 198 |

The Maia-adjusted policy changed the first pick for 161 accounts and replaced 300 of the 3,600 game selections. At the 0.05 threshold it found 1,946 errors against Maia’s 1,937. The gain was **0.25 percentage points** with a paired 95% interval of **−0.50 to +1.00 points**. A total of 97 accounts gained, 88 lost and 1,015 tied. At 0.10 it found six more. Mean loss rose by 0.00034 with a paired interval of −0.00088 to +0.00156.

The prediction and selection tasks put weight on different moments. Maia selected 433 fourth turns, 1,247 eighth turns and 1,920 fourteenth turns. Adjustment changed that to 488, 1,255 and 1,857. The strongest forecasting signal affects a small share of high-risk slots. A lesson also needs a meaningful alternative, a stable explanation and a learner who values that comparison. None of those qualities was measured by this ranking test.

[Frozen protocol](frozen/PROTOCOL.md) · [Complete aggregate with calibration bins and paired differences](results/maia-frozen.json.gz)

## What it costs

The actual model stage used three workers and took 491.2 seconds for 106,200 forecasts including board reconstruction and file work. Scoring nine alternatives from the saved forecasts took 2.77 seconds across 28,735 test decisions. Search, selection and judging took another 966.9 seconds on three workers. These batch measurements cannot establish interactive latency.

A [separate JavaScript benchmark](bench/cost.py) used 24 artificial observations at one turn and 32 legal queries averaging 30.4 choices. Warm median arithmetic cost was 0.0018 ms per query and 0.018 ms to rebuild that turn’s counts. The 24 input distributions took 20.9 KB of JSON. The Python and JavaScript results agreed to within 1.2 × 10⁻¹⁶ before and after withdrawal. The practical cost is obtaining historical predictions. Compute them opportunistically on import, preserve a versioned source for recomputation, and let an ordinary review proceed without waiting for them.

## The parser challenge

The first parser rejected legal SAN carrying trailing annotations such as `?!`. Among the first 2,000 otherwise eligible, in-month records from each source, the strict parser rejected 292 in April, 414 in May and 476 in June. Removing only the terminal annotation symbols restored all 1,182 in this [separate diagnostic](results/annotation-results.json). These prefixes may systematically include previously analyzed games or annotated mistakes. We kept the original output intact and defined a [separate sensitivity study](sensitivity/PROTOCOL.md). It can change both the sample and the available histories.

### The corrected sample

The follow-up used the same verified April, May and June archive frames. It restored 4,929 annotated prefixes among 26,244 retained May games and 1,942 among 9,600 June games. It reselected 1,200 accounts under the original rules. As a result, the two studies can overlap without comprising identical accounts or histories. This is a sensitivity analysis.

On **26,332 new June boards**, Maia reached 52.03% top-choice accuracy and the adjustment reached 52.86%. The paired gain was 0.83 percentage points with a 95% interval of 0.47–1.20. It saved 0.04587 bits per decision with a 95% interval of 0.03873–0.05302. It helped 749 accounts by log score and hurt 451. Brier improved from 0.6153 to 0.6060 and the calibration gap moved from 0.53 to 0.51 percentage points.

At the fourth turn the gain was 3.37 points and 0.14588 bits. At the eighth turn the gain was −0.03 points and 0.02551 bits. At the fourteenth turn the corresponding values were −0.03 points and −0.00126 bits. Annotation status was never an input to prediction. The 5,319 new positions from annotated prefixes gained 0.05566 bits and the 21,013 others gained 0.04306. These groups differ in more than the presence of an annotation.

### How much history?

We held the test positions and participants constant. Only the number of May games used in the adjustment changed. The full record still determined whether the board was new. This addresses the value of historical model calls among active players. A true newcomer with three games could behave differently.

| Same-color May games used | Top-choice gain vs Maia | Bits saved, 95% interval | Bits saved at fourth turn |
|---|---:|---:|---:|
| 1 | +0.12 pp | 0.00635 [0.00439, 0.00830] | 0.01957 |
| 3 | +0.37 pp | 0.01422 [0.01089, 0.01754] | 0.05048 |
| 6 | +0.56 pp | 0.02347 [0.01902, 0.02792] | 0.08097 |
| 12 | +0.65 pp | 0.03537 [0.02960, 0.04114] | 0.12085 |
| All 12–24 | +0.83 pp | 0.04587 [0.03873, 0.05302] | 0.14588 |

Twelve games retained about 77% of the full average log-score improvement and 83% at the fourth turn. The group with one earlier game had a top-choice interval spanning zero. The curve suggests a small, incremental import budget. It does not establish a hard threshold before which personalization is useless.

### Time, changing conditions and identity

November supplied a second check on the May history without updating it. A total of 613 accounts contributed at least four same-color games, 4,527 games in all. The median gap from the last May game to the first June game was 23.0 days in the June cohort. For the November returners the median gap from May was 175.8 days. November novelty excluded positions in the retained May games and earlier retained November decisions. Positions in June could recur.

For the **same 613 returners**, the average gain on new positions was 0.05262 bits in June and 0.04706 in November. The paired change was −0.00556 bits with a 95% interval of −0.01697 to +0.00585. Across 12,488 new November boards the top-choice gain was 0.99 points. The fourth-turn gain was 3.55 points. Selection of active returners, the unobserved games in between and the definition of novelty limit what this says about forgetting.

June decisions with a clock family different from the player’s majority May family gained 0.01572 bits, with a 95% interval of −0.00423 to +0.03567. The families split at 480 estimated seconds. In November the corresponding gain was 0.04257 bits, with a wide interval of 0.01052–0.07461. For rating changes of at least 100 points from the May mean, June gained 0.03448 bits and November gained 0.04131. These subsets can mix changes in context, real skill, opponent pool and which players remain active.

As a synthetic stress test, replace a fraction of the player’s historical observed and expected counts with those of a matched player, scaled to the same sample size. At 25% contamination the June advantage was still 0.04324 bits. At 50% it was 0.03096. Using only the other account’s history at its own sample size lost 0.04048 bits. **A good prediction cannot verify who is playing.** Keep identities separate and let the player begin a new repertoire period explicitly.

[Follow-up protocol](sensitivity/PROTOCOL.md) · [Exact-board and sequential checks](rehearsal.md)

### Did the corrected shortlist recover more errors?

All 1,200 corrected-sample accounts qualified. The menu contained 80,976 candidates on 26,332 new boards and covered an average of 75.5% of Maia’s probability. A total of 17,457 boards in 9,038 games had positive risk. Fresh searches judged 8,555 unique selections. The exercise stage took 1,051 seconds with three workers.

| June selector after parser repair | Loss ≥ 0.05 among 3,600 slots | Difference vs Maia, 95% interval | Loss ≥ 0.10 | Lists changed |
|---|---:|---:|---:|---:|
| Uniform eligible sample | 999 | −26.22 pp [−28.07, −24.38] | 468 | 1,189 |
| Maia | 1,943 | Reference | 1,161 | 0 |
| Raw counts | 1,173 | −21.39 pp [−23.08, −19.70] | 751 | 1,162 |
| Empirical E adjustment | 1,933 | −0.28 pp [−1.11, +0.56] | 1,152 | 454 |
| Maia E adjustment | 1,927 | −0.44 pp [−1.17, +0.28] | 1,160 | 377 |
| Damped adjustment | 1,931 | −0.33 pp [−0.86, +0.19] | 1,154 | 206 |
| Maia E adjustment only at turns 4 and 8 | 1,939 | −0.11 pp [−0.76, +0.53] | 1,153 | 308 |

The personal policy changed 148 first picks, replacing 397 slots and 327 games. It found **16 fewer** moves above the 0.05 threshold than Maia. Of 1,200 accounts, 77 gained, 95 lost and 1,028 tied. Mean loss changed by +0.000006 on the 0–1 scale, with a paired 95% interval of −0.00118 to +0.00120. Restricting personalization to the first two checkpoints also lacked a clear advantage. It changed 308 lists and found four fewer errors.

We checked sensitivity to the normal interval using a second, post hoc calculation. Each account can gain or lose at most three flagged moves. For the main comparison the published counts of wins, ties and losses plus the rounded mean and interval determine the aggregate distribution of these integer changes uniquely. For example, in the corrected sample 95 accounts lost one flag, 1,028 tied, 75 gained one and two gained two. Convolving this empirical distribution 1,200 times computes the distribution of the total under ordinary paired resampling of accounts with replacement.

| Comparison to Maia | Net flags at 0.05 | 95% bootstrap range for net flags | Two-sided sign probability |
|---|---:|---:|---:|
| Original | +9 | −18 to +36 | 0.557 |
| Corrected sample | −16 | −42 to +10 | 0.195 |
| Corrected sample, turns 4 and 8 only | −4 | −27 to +19 | 0.800 |

The sign calculation compares gains with losses among non-tied accounts under equal probabilities. These checks treat accounts as independent and do not account for comparing multiple policies. They cannot correct for shared opponents, selection into the study or engine noise. The original and corrected samples can overlap. Do not pool them.

**Recommendation.** Use ordinary model risk to narrow a list of unfamiliar positions when the answer must remain hidden. For a completed game with a known move, inspect the actual decision directly. Choose a lesson only after verifying the proposed alternative, the opponent’s best response and the player’s interest. Keep exact opening recall and optional personalized rehearsal separate. There is little evidence here that personalized move prediction improves a three-item exercise list.

[Corrected aggregate](results/maia-adjusted.json.gz) · [Bootstrap and sign calculations](bench/shortlist.py) · [Additional uncertainty results](results/shortlist-results.json)
