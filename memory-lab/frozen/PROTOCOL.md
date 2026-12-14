# Does a player’s history improve the coach’s choices?

This follow-up was designed after the smaller historical study. It uses different archive windows and the pinned deployed Maia-3 5M model. The target is transfer beyond repeated boards. Prediction, exercise choice and learning are separate outcomes.

## Frozen sample

Use the first 2, 18 and 14 full pzstd frames respectively of the April, May and June 2015 Lichess rated standard CC0 archives. Retain complete PGNs in the matching UTC month. April supplies up to 40,000 pool games. May supplies player history. June is held out. A forecast always uses predecision features and a frozen May profile. No June outcomes update any forecast. Eligibility includes standard starts, two named sides, both pregame ratings, at least 28 plies and 180–1,799 estimated seconds including 40 increments. The focal rating must be 1,100–1,999. The length filter selects surviving games and the archived dates may overlap external model pretraining.

Use one color per account. Rank candidates by a fixed digest, prefer the side with the most usable training records up to 24, then break ties deterministically. Take the latest 12–24 eligible May games and earliest eight eligible June games of that color. Keep games disjoint across profiles. Stop at 1,200 accounts or exhaustion. No sample expansion after observing scores. Use separate game identifiers only inside the private preparation process. Discard public account names, URLs, raw dates and identifiers on preparation. Prefixes and behavioral data are still sensitive and remain private. Release only aggregates.

Inspect own moves 4, 8 and 14 in each retained game. A primary decision has at least two legal moves, no equal position on an earlier own turn through move 14 in retained May games and no equal position on an earlier retained June own turn. Key by placement, turn, castling and legal en passant. Evaluate repeats separately. Also report positions past a first four-ply sequence absent from May. This definition of new is relative to a bounded record.

## Forecast comparison

The governing implementation is the pinned TypeScript MaiaTemptingMoves with the original position, full UCI move prefix, self and opponent ratings. Its encoder reads up to eight boards. Use the faster CPU ONNX implementation only if it agrees on legal support and maximum absolute probability error is below 0.0001 in the smoke comparison. Report the parity test. The model and engine binaries are hashed. Never substitute a different model silently.

The empirical prior is restricted to legal moves. It smooths observed side and turn frequencies by one per legal action, then a rating and speed cell by 10 prior observations, then exact-position counts by 4. Maia is the principal comparator. For each same-side own turn, O is the May count for a UCI move and E is the sum of that move’s predicted probabilities in May. A move unavailable in a position has zero exposure there.

Compare the following legal distributions.

* Empirical prior, Maia, and empirical prior updated with its own ratio.
* Maia plus raw legal move counts with four prior observations.
* Maia times (O+1)/(E+1) using E from the empirical prior.
* Maia times (O+1)/(E+1) using E from Maia. This is the primary challenger.
* Maia times the square root of its ratio clipped to [0.5, 2].
* Maia times the Maia ratio from another same-color player paired by training rating within the same majority speed group where possible. Use adjacent pairs, a last triple for odd sizes and a same-color fallback for a singleton.
* For exact repeats only, blend 65% last recorded matching move and 35% Maia, otherwise fall back to Maia.

Renormalize after multiplying. Main endpoint is the paired change in mean per-account log loss in bits, with a probability floor of 1e−15 only when scoring. Also report top-choice accuracy, multiclass Brier score, ten equal-width bins of top-confidence calibration, opportunity-weighted values, equal-account means, paired win/loss/tie counts and descriptive 95% normal intervals. For placebo comparisons allow for matching dependence by clustering on connected matching groups. Break ties in move order lexicographically. Report own-turn and rating subgroups. Avoid selecting a winner solely from auxiliary comparisons.

## Exercise selection

For each primary root, use a fixed common candidate menu formed by the union of the top two predictions from Maia, raw counts, pool-exposure ratio, Maia-exposure ratio and damped ratio. Stockfish 17.1 uses one thread, fresh hash, 8,000 nodes on the unforced root and 4,000 nodes on each forced alternative. A candidate incurs its nonnegative loss in the mover’s winning chance, with mate mapped to the saturated endpoint and non-mate centipawns clipped to ±1,000 under the logistic coefficient 0.00368208. The best move and a move delivering mate incur zero. Ignore losses below 0.05. Multiply the surviving losses by the model’s unnormalized probability mass on those moves. Unevaluated moves contribute zero. Report menu mass. This is an estimate of predictable error risk. The selection function has no access to the played reply.

Take the top three positive-risk roots across distinct games for each model. Also select a deterministic uniform comparison from the eligible games, one eligible root per game. Require three eligible games for all paired shortlist comparisons. Break ties by retained game order and turn. After all lists are fixed, independently score the actual move at their union with fresh 40,000-node root and forced-move searches. Report account-paired mean loss, losses of at least 0.05 and 0.10, changes of the top root, changes of the set, slots replaced and turn composition. These are checks on exercise allocation and held-out error concentration, not learning outcomes.

## Limits and capacity

Maximum workload is 115,200 Maia forecasts plus the small parity test, up to 28,800 prospective held-out roots and up to 18 distinct judged roots per profile. The search ceiling is roughly 3.12 billion requested nodes if every candidate menu has ten distinct alternatives and every list differs. Node budgets are approximate. A tiny synthetic smoke test exercises the pipeline. The public archive study is a separate run. Report missingness and the realized cohort rather than increasing the sample after observing outcomes.
