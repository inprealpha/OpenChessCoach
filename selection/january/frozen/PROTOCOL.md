# January test of how much an unlisted move should count

This is a prospective local protocol, to be frozen by file digest before the first new engine search. It follows exploratory results on a different collection. Source availability, metadata, sample size and move lengths have been checked. A separate two-game smoke test uses earlier games only. This protocol has no external registration.

## One primary question

Does giving some weight to unlisted moves find more recorded errors than OpenChessCoach’s current listed-error rule? Use one decision per player, matched within the same completed game, same candidate positions and same rating inputs. The target is a turn worth reconsidering. Recorded choices cannot show whether a learner would repeat an error, benefit from a prompt or improve at chess.

Keep **484/889** fixed. This was the fraction of unlisted recorded moves judged errors in the development histories from the earlier 576-game study. Neither the coefficient nor a model parameter will be fitted on the new games.

## Independent public source and exclusions

Use all of [January 2013, standard rated Lichess games](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst), released under [CC0](https://database.lichess.org/). The compressed file matches the [published digest](https://database.lichess.org/standard/sha256sums.txt). Exclude the entire [earlier 20,058-row mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212) using both usernames, game ID and normalized movetext. Any one match excludes the game. This covers all 15,635 distinct case-folded handles in that source.

```text
aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635  January archive
e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129  earlier mirror
2d0f0e6d625703dca709f0758d907c8d6efa3279cfbc84bcb1feb46271306e72  deidentified input
```

[The sampler](sample.py) requires two distinct named players, both pregame ratings in 100–3500, ordinary initial chess, a valid game ID, no explicit bot title, at least nine plies and 480 ≤ base seconds + 40 × increment seconds < 1,500. Remove move numbers, results, annotation symbols and comments before comparing movetext. Ignore wins, losses, terminations, labels, clocks spent and subsequent results when selecting. Retain all 768 assignments in the denominator. A game with no eligible turn scores zero under all rules. A parser or search failure requires diagnosis and deterministic retry with the same frozen sample. No replacement games.

The source contains 121,332 games. Of 38,332 qualifying records, 34,663 remain after the prior-source exclusions. They contain 3,242 distinct handles. For each game-side pair, hash `OpenChessCoach-public-replication-2013-01-v1|`, followed by the game ID, a vertical bar and lowercase side name, using SHA-256. Sort by ascending digest within pregame rating band. Fill the less common bands first in this order.

1. Below 1200
2. 1800 and above
3. 1200–1499
4. 1500–1799

Keep 192 per band with no game ID, movetext or username repeated on either side. This gives 1,536 distinct handles and 48,608 plies. Usernames are an imperfect proxy for people. The data may overlap Maia training and describe an older period of play.

## Scores and controls

Reconstruct the board before each chosen-side move on plies 9–160. Exclude repeated positions within a game using placement, side, castling and en passant, terminal boards, draw claims and single legal replies. Stop after an automatic ending. Use the application’s Stockfish 18 Lite, one thread, depth 14, five lines, fresh search state. Keep at least two listed candidates and a best chance strictly between 5% and 95%. Repetition-aware candidates use the prefix only. Shortlist the first four positions ordered by listed Best or Good count divided by all legal moves, then earliest ply.

Use Maia-3 5M locally with the position prefix and each side’s pregame rating. For each shortlisted turn, let L sum probabilities of listed moves graded Inaccuracy, Mistake or Blunder. Let U be one minus the summed probabilities of all listed moves. Each score chooses its maximum, with ties going to earlier shortlist order. A single available choice requires no forecast. Only the following first comparison is primary.

- **Primary** compares L + (484/889) × U against L.
- **Controls** include the first shortlisted position, a deterministic uniform draw from the eligible pool, and L + U. The uniform draw uses the first 32 bits of SHA-256 over `OpenChessCoach-2013-uniform-v1|` and the zero-based sample index.
- **Cost match** uses the weighted score only when the list has at least one error, assigning zero otherwise. L can skip such positions. Report logical forecast counts, with no extra search charged for a reused evaluation.
- **Profile check** repeats both primary rules with 1500 for both players, the application’s fallback when ratings are unknown. Results with actual ratings stay primary.

The runner reuses the common application engine, grader and Maia modules at revision `992c0481cd344c590e56a1692b4985f7225dc946`. It implements the selection logic independently. The primary rule comparison changes only the use of unlisted mass and the additional calls needed to evaluate that mass.

## Independent label and decision

After all choices for a game are fixed, use native Stockfish 17.1 on each distinct selected turn. Clear 16 MiB of hash before each one-thread, one-line, 180,000-node search on the board before and after the recorded move. Adjudicate terminal and repetition states from the game history. Use the application grader on the best and recorded scores. Top moves and immediate mates receive Best. A loss of 5, 10 or 15 chance points defines Inaccuracy, Mistake or Blunder. A loss of at least 300 centipawns makes the move at least a Mistake unless it still forces mate. Both engines share ancestry.

The primary outcome is Inaccuracy or worse. A severe error is Mistake or worse. Report coverage, same choices, both directions of discordance, mean engine loss, and outcomes for each method. The primary estimate is the paired difference in error discovery per game with equal weight per assigned player. Compute an exact empirical percentile bootstrap by drawing 192 game pairs with replacement within each band. Convolve the four distributions of paired differences. Use the 2.5th and 97.5th percentiles.

Treat the weighted rule as a candidate for adoption on this proxy if the error gain is at least three percentage points, its paired 95% lower bound exceeds zero and the severe-error gain has a lower bound above −3 points. Otherwise keep the current rule as the default pending further evidence. At 12.5% discordance, 768 pairs have roughly 80% power for a 3.6-point difference under a two-sided 5% normal approximation. This planning estimate concerns the primary outcome only.

As a descriptive site proxy, weight the four matched band differences by the preselection frequencies of all eligible game sides remaining in this source. In ascending rating order those counts are 2,082, 23,703, 37,824 and 5,717. This sensitivity changes rating mix only. It cannot recover a representative site, app or individual effect. Other controls, subgroups and probes are exploratory. No outcome-dependent stopping or retuning.

## Resources

At most 21,116 eligible pre-engine roots and 6,144 forecasts across the two rating modes. At roughly 0.4 CPU seconds per root, the before-position pass takes about 2.35 core-hours. Allow another one to two core-hours for predictions, board reconstruction and native judgments. Each process runs one engine thread at a time. Use up to eight workers and disjoint index shards. Keep checkpoints per whole game. Merge only complete, nonoverlapping packets with identical code, protocol, model, input and engine digests.
