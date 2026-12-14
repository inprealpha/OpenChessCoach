# What to predict during opening rehearsal

The simplest useful question is often “What did I play here last time?” A coach can recover that move exactly. Predicting what the player would try today is a different question. The two comparisons below were designed **after seeing the [main study](maia.md)**. They reuse its stored inputs and add no engine searches. They are exploratory.

## A familiar position

Retrieve every earlier eligible game with the same position, mover, castling rights and legal en passant. Keep its last matching move if the board occurred more than once in that game. This avoids counting a repetition cycle as several independent games. Give the player an option to exclude games from an older repertoire.

Across 844 accounts, 1,963 June decisions matched a May position. Of these, 1,898 were fourth turns. The table gives account-weighted accuracy, log loss and Brier score, plus an opportunity-weighted calibration gap.

| Forecast | Top choice | Bits lost | Brier | Calibration gap |
|---|---:|---:|---:|---:|
| Maia | 49.25% | 2.080 | 0.6228 | 1.88 pp |
| Adjustment from the same turn on other boards and these boards | 65.81% | 1.593 | 0.4860 | 10.34 pp |
| Last matching move with 35% Maia weight | 70.95% | 1.540 | 0.4531 | 5.74 pp |
| Same-board counts with four Maia observations | 66.74% | 1.566 | 0.4787 | 11.87 pp |
| Last move if one game, four Maia observations otherwise | 71.34% | 1.523 | 0.4549 | 6.68 pp |
| Same-board counts with one Maia observation | **72.00%** | **1.441** | **0.4217** | 4.82 pp |

For the last row the forecast of a move is `(times played + Maia probability) / (matching games + 1)`. With one observation, the most likely move always matches that earlier choice. The top-choice advantage over using the last move was 1.05 percentage points, with a descriptive paired 95% interval of 0.21–1.89. The log-loss advantage was 0.099 bits per decision, with an interval of 0.064–0.134.

* **One prior game.** Across 1,184 decisions, the last move and one-prior counts both reached 68.05% top-choice accuracy.
* **Two to four prior games.** Across 702 decisions, the last move reached 77.92% and one-prior counts reached 80.90%.
* **Five or more.** Seventy-seven decisions from 50 accounts are too few for a precise claim. Accuracy was 80% and 82% respectively.

The product can show the earlier games and their actual moves. Use the adjusted forecast internally if an opening rehearsal needs one. Avoid displaying a precise personal likelihood. The measured calibration gap, historical population and dependence on continuing the same repertoire make such a number difficult to interpret.

[Exact replay code](bench/exact.py) · [Aggregate with per-turn sample counts](results/exact-frozen.json)

## A previously unseen position

The personal adjustment can improve the average while doing worse for many players. Here is a way to limit the cumulative log-loss cost of trying it. Let **A** be Maia and **B** be the personalized forecast on the current board.

1. Start with weight one half on each. Maintain a score `d` initialized to zero for this player and phase.
2. Forecast using the weighted mean, with odds for B over A equal to `2^d`.
3. After observing an eligible move, add `log2(B(move) / A(move))` to `d`. A positive increment means the personal forecast gave the chosen move more probability.
4. Process only completed games. During retrospective replay, score each forecast before using that move. Its effect can reach the next decision. Do not use a coach-assisted answer or an already-revealed exercise.

For this replay the personal distribution stayed fixed to May evidence. We updated the mixture in June across new boards on turns 4, 8 and 14, starting afresh for each account. We normalized both distributions after applying a tiny probability floor. The base and direct-adjustment results reproduce the original scores to published precision.

| New-board strategy | Top choice | Bits saved vs Maia | Accounts better by >1 bit in total | Accounts worse by >1 bit |
|---|---:|---:|---:|---:|
| Direct personal adjustment | 52.78% | 0.04944 | 554 | 230 |
| Always average the two | 52.69% | 0.04174 | 461 | 58 |
| Update the weights after observations | 52.78% | 0.04628 | 430 | 0 |

The updated mixture saved 0.04628 bits per decision with a paired 95% interval of 0.04101–0.05156. It sacrificed 0.00316 bits on average against direct adjustment. It kept the same 786 accounts ahead of plain Maia and 414 behind in cumulative log loss. Under the matched-player substitution, updating weights reduced the average penalty from 0.04248 to 0.00767 bits. Getting the wrong history still hurt. A forecast must never be used to authenticate the player.

### What the one-bit result covers

Multiply each expert’s probabilities of the observed moves across the sequence and call those products `a` and `b`. Updating weights as above gives a sequence probability of `(a + b) / 2`. This follows by cancellation. Each step divides the new average of products by the preceding one. The result is at least half of the larger product, so the full-sequence log loss is at most **one bit worse than the better of those same two experts**. The proof works for any sequence of observed moves. It provides no guarantee for the next move, top-choice accuracy, calibration, teaching quality or any interval chosen after the fact.

In a [synthetic stress test](results/adapt-results.json), two abstract forecasters gave opposite binary probabilities of 90% and 10%. Sixteen consecutive outcomes favored B, followed by eight favoring A. The cumulative mixture stayed within one bit of the better whole-sequence expert while losing **25.36 bits to A over those last eight outcomes**. Restarting at the known switch cut that suffix penalty to one bit. An explicit change of repertoire is a good reason to offer a fresh start. Each restart begins a new comparison. A new person needs a separate vault.

A withdrawal also affects later evidence. In the [legal-board replay](bench/adapt_guard.py), deleting one earlier game turned a later repeated position into a new one. Rebuilding only the original move counts gave a 50.15% castling forecast with stale mixture weights. Replaying the retained evidence in order gave 50.95%. Removing the other training game restored the 55% baseline. The probabilities are fictional. The dependency is real. Rebuild the forecast, the list of eligible decisions and the weight updates together.

[Mixture implementation](bench/blend.py) · [Aggregate effects and controls](results/blend-frozen.json)

## Retesting with the corrected importer

On [the corrected sample](maia.md), true repeats gave nearly the same practical result. In June there were 1,967 decisions from 828 accounts. Maia, the last matching move and one-prior counts reached 49.57%, 69.93% and 71.02%. In November the corresponding figures on 844 decisions from 380 returning accounts were 51.15%, 68.67% and 70.03%. The November top-choice difference between counts and last move had a 95% interval from −0.12 to +2.83 points.

On new June positions, direct adjustment saved 0.04587 bits and the updating mixture saved 0.04396. In November the mixture saved 0.04637 starting afresh, and 0.04963 carrying June’s final odds forward. The paired difference was 0.00326 bits with a 95% interval of 0.00135–0.00517. Carrying the earlier weights left **48 of 613 accounts worse than Maia by over one bit in November alone**. The full-sequence bound includes the earlier June period. A fresh start restores the bound for November separately.

[Corrected exact replay](results/exact-adjusted.json) · [Corrected mixtures](results/blend-adjusted.json)

## Where to spend the first historical model calls

Combine the disjoint decisions after the fact. Use a last-move lookup or matching counts on boards encountered in May. Adjust unfamiliar positions at the stated checkpoints. Leave all other forecasts at Maia, including June-only repeats. Each decision has equal weight here. Reconstructing this table from aggregates cannot supply a paired account interval.

| Strategy | Original June, 28,735 decisions | Corrected June, 28,740 | Corrected November, 13,542 |
|---|---:|---:|---:|
| Maia | 51.65% | 51.94% | 51.41% |
| Replace only exact matches with last move | 53.12% | 53.42% | 52.74% |
| Replace only exact matches with one-prior counts | 53.19% | 53.51% | 52.84% |
| Counts plus new fourth turns | 54.04% | 54.29% | 53.62% |
| Also adjust new eighth turns | 54.17% | 54.27% | 53.71% |
| Also adjust new fourteenth turns | 54.13% | 54.26% | 53.56% |

In the original sample, 6.8% of decisions were exact matches to May. One-prior counts on just those positions supplied **443 additional correct top guesses**. Adjusting all 26,361 previously unseen boards supplied 269. Counting repeated positions requires no historical model forecasts. The one-prior rule uses Maia on the target board.

A frugal corrected-sample variant used all exact matches but only the latest 12 same-color fourth-turn forecasts per player. It supplied 656 additional correct top guesses in June. Using all available fourth-turn forecasts supplied 674. The higher-cost variant that also adjusted the eighth turn improved the full probability distribution while contributing four fewer correct first guesses in that sample. The choice depends on whether the rehearsal needs one plausible move or a distribution of alternatives.

These figures cover a selected mixture of three opening and early middlegame checkpoints. A player who rarely repeats an opening or trains endgames has different opportunities. The calculations give no estimate of the number of additional good lessons.

[Combination code](bench/combine.py) · [Original results](results/combined-frozen.json) · [Corrected results](results/combined-adjusted.json)
