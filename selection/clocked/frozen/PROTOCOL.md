# Will half credit find more errors in recent blitz and rapid games?

This prospective local test has one decision. Compare a fixed, cost-matched change to the selector against the existing listed-error rule. The decision concerns a first blind exercise in one already scored game with local Maia available. The target is finding a recorded move worth reconsidering. This test cannot establish that the player would err again or learn more. No person participated in a training trial.

This design follows earlier development and January 2013 work. It is frozen locally before running either engine or Maia on these assignments. Archive availability, sample counts, movetext structure, pre-move clock availability and code behavior on two earlier games may be checked before the freeze. There is no external registration. No score-based exclusions, stopping, weight selection, or threshold changes.

## One production comparison

For the first four shortlisted turns, let L and S be Maia's probability mass on listed errors and listed sound moves. U = 1 − L − S is the omitted mass. Both rules skip every turn without a listed error. Both start with the first shortlisted turn and score zero, update only on strict improvement, and use no forecast for a single available turn. Retain that first turn when nothing improves on zero. In production an unavailable model or missing forecast keeps the current fallback.

* **Current** uses L.
* **Proposed** uses L + U/2, giving half credit to omitted mass only where the current rule requests a forecast. On those turns this equals (1 + L − S)/2 under normalized probabilities. The constant matters if implementing a zero-initialized search. Comparing L − S to an initial zero would change the fallback.

Use the same probabilities for both rules. Each production rule has the same number of logical calls. No extra query to Maia or Stockfish is needed to deploy the change. The half coefficient is fixed for simplicity. It is a ranking heuristic with no claim of move-level calibration.

Keep the January decision thresholds. A candidate qualifies on this proxy if its gain in the fraction of assignments finding Inaccuracy or worse reaches **3 percentage points**, the paired 95% interval has a lower endpoint strictly above zero, and the paired 95% interval for Mistake or worse has a lower endpoint strictly above −3 points. Otherwise retain L. At 1,280 assignments this means net at least 39 more errors, a positive lower bound in counts, and a severe-error lower endpoint of at least −38. Only this comparison determines the recommendation. Any adoption remains conditional on unchanged operational behavior.

## Source and assignment

Use the [official rated standard Lichess archives](https://database.lichess.org/) distributed under CC0. [The frame manifest](frames.json) records month URLs, total sizes, inclusive byte windows and offsets, and SHA-256 digests for one whole checksummed pzstd frame per window. Full-month hashes were not verified. Months in chronological order are February and August 2022, May and November 2023, March and September 2024, April and October 2025.

With zero-based month index i, put each month in fractional eighth (3i + 1) mod 8 of its compressed file. Within that eighth use the first 32 SHA-256 bits of `OpenChessCoach-clocked-frame-v1|` followed by YYYY-MM as a big-endian integer divided by 2³². Round the resulting byte offset down. Request 10,000,000 bytes and take the first whole pzstd frame starting there or later. Exclude boundary fragments by requiring complete PGN event delimiters on both sides. These are eight short windows, each roughly 4–10 minutes of starts. They do not represent all hours, geographic areas, or players.

Exclude **both entire prior sources** before assignment. Check both case-folded handles, game ID, and the digest of the complete normalized SAN line against the [earlier CSV](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212) and the [January 2013 archive](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst). Remove annotations, move numbers, results and comments. One match suffices to exclude. In total these prior files contain 20,498 distinct handles, 140,445 distinct game IDs and 139,358 normalized texts.

Require two distinct named players, no explicit BOT title, standard initial position, valid game ID, both pregame ratings in 100–3500, at least nine plies and clock tags on plies seven and eight. Use Lichess time control cutoffs on base seconds + 40 × increment. Blitz is [180, 480) and rapid [480, 1500). Do not use clock values, results, termination, existing analysis, or later game outcomes to pick assignments.

For each surviving game-side pair compute SHA-256 of `OpenChessCoach-clocked-2022-25-v1|`, game ID, a vertical bar and lowercase side name. Visit months in chronological order. Within each month fill rapid then blitz, each in band order below 1200, 1800+, 1200–1499, 1500–1799. In each cell take the first 20 by increasing digest, without reusing any handle on either side, game ID or normalized movetext across the entire study. The assignment's index is its zero-based acceptance order. Usernames are imperfect proxies for people. Games may overlap Maia training.

[The sampler](sample.py) found 115,588 complete records, 70,834 eligible and 70,055 after historical exclusions. There are 1,280 selected games, 2,560 distinct handles, 86,456 plies and at most 38,009 pre-engine turns. Each speed contributes 640 games and each rating band contributes 320. The selection input and clocks are separate, locally held files. Neither contains handles, URLs, game IDs or engine annotations. Move sequences can still be identifiable.

```text
e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129  earlier CSV
aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635  January archive
d97eb2f1e9f6501ae6494a1e86fe465c25b0e8e25455c9cf85d3b7fabc1160e0  input.json
47e8abf3583b2c06264f6a45bec35398fdf544e970f9b4eb3936584563217c22  clocks.json
```

## Blinding and labels

Reuse the January search and grader at the OpenChessCoach revision pinned in the runner. Reconstruct the assigned side's positions on plies 9 through 160. Exclude repeated positions, claimable or terminal positions and those with fewer than two legal moves. Stop at an automatic ending. At each remaining root use Stockfish 18 Lite, one thread, depth 14 and five lines with fresh search state. Use the position prefix when grading listed alternatives, including repetitions. Require at least two listed candidates and best winning chance strictly between 5% and 95%. Shortlist the first four turns ordered by ascending listed Best or Good count divided by legal count, then earliest ply.

Maia-3 5M sees only the prefix with both actual Lichess pregame ratings. This assumes rating-from-game enabled and known ratings in a supported pool. As a separate sensitivity run both selectors at 1500 for both sides. That is a neutral missing-rating approximation. A known profile may supply a different rating when the game rating is absent or disabled. Keep default selection behavior when no forecast is available in production. In this offline validation a missing engine forecast, parse error or failed search requires correction and deterministic retry with the same assignments.

The earlier 484/889 coefficient is a descriptive control with the same listed-error gate. Other controls are the first shortlisted turn and a uniform turn from all eligible positions in chronological order, indexed by the floor of the pool size times the first 32 big-endian SHA-256 bits of `OpenChessCoach-clocked-uniform-v1|` plus decimal assignment index divided by 2³². The second rating mode is for validation only.

Fix all choices in each game before grading the recorded move at each distinct chosen turn. The adjudicator is native Stockfish 17.1 with one line, one thread and 180,000 nodes, clearing 16 MiB of hash before each before/after search. Account for terminal states and repetition with the game prefix. The application grader treats top moves and immediate mates as Best. Losses of 5, 10 and 15 chance points indicate Inaccuracy, Mistake and Blunder. Losing 300 centipawns is at least a Mistake unless the move still forces mate. These engines share ancestry and the label has finite-search error.

## Locked analysis and clock check

Retain every assignment in the primary denominator. No eligible turn scores zero for all selectors. Report coverage, equal choices, discordance in both directions, error and severe-error yields, conditional mean loss in probability units, and logical calls. For each outcome resample paired assignments with replacement independently within each of the 64 month × speed × rating cells, 20 draws per cell. Compute the exact empirical percentile interval for the sum of paired differences by integer polynomial convolution. Use the first cumulative mass reaching 2.5% and 97.5%, and divide by 1,280. This conditions on the sampled windows. It does not estimate variation across entirely new windows. At 12.5% discordance, a normal approximation gives about 80% power for a 2.77-point difference at a two-sided 5% level. Power for clearing all decision criteria is lower.

To test whether a gain is confined to low time, use the mover's own post-move clock at ply p−2 as the clock **before** the move on ply p. This includes any increment already awarded. Never use p's clock, the opponent's clock, or time spent on p. The worker never reads the clock array. The reporting step joins clocks only after picks and labels are frozen. All 38,009 possible pre-turn values are present.

Define low time once as 30 seconds or less. Partition paired results into both above 30, both low, only the proposed turn low, only the current turn low, unknown and no choice. Decompose the total net gain into those mutually exclusive groups. For the ample-time contribution set the paired difference to zero outside the both-above-30 group, retain the full denominator, and repeat the same stratified interval. A positive lower bound is evidence against a gain confined to low-time pairs. Otherwise the test is inconclusive on this explanation. This is a descriptive falsification check, with no clock-based reranking, sample replacement or decision threshold changes. Coarse clock rounding, increments, varying time controls and selection on two chosen turns limit interpretation.

Also report descriptive differences by speed, month and band, and poststratify the 64 cell differences to the observed eligible game-side counts after historical exclusions. These summaries and other controls cannot change the production decision. There is no claim of representative app usage, learning, or causal time effects.

Keep checkpoints, packets and compute inputs private. Share aggregate findings, method, source offsets, and digests only. Combine only complete packets with matching input, protocol, code, model, engine and clock digests and disjoint assignment indices.
