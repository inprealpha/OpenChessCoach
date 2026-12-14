# Does it matter whose history we use?

**Player history changed five of 124 practice choices.** On those five, native Stockfish found an error three times with the player's own history and twice with a fixed weight of ½. Across the full set, both rules found 34 severe errors. These results give little reason to replace ½ with a personal estimate. These data leave room for better ways of using a player's history.

[Results](TABLES.md) · [Evidence](evidence.json) · [Earlier selection study](../selection/README.md)

## Try giving each player someone else's history

Stockfish lists up to five choices. Maia estimates the probability of each legal move. We score the position by adding the predicted probability on listed errors to a fraction of the probability outside the list. We varied just that fraction. Maia still saw the same board, recent play and both game ratings.

One rule uses ½ for everyone. Another estimates the fraction from each player's first eight games. We can test whether that estimate carries information by shuffling the fitted fractions among players and keeping everything else fixed. We can also shuffle within four rating bands to limit how often a beginner gets an expert's estimate.

For 32 players, we compared the forecasts with the recorded moves on 3,384 decisions in their next four games. Brier loss measures the mean squared gap between the score and the binary error label. Each player counts equally. Lower is better.

| Source of the weight | Mean loss under native Stockfish |
| --- | ---: |
| Random assignment across all players | .145620 |
| Random assignment within rating bands | .144344 |
| Player's own earlier games | .143274 |
| Fixed ½ | .143349 |

The correct match beat most random assignments. Across all players, **0.65%** of shuffles did as well or better. Within rating bands, **5.57%** did. The first shuffle can reward coarse skill differences. Even within bands, histories can reflect rating, opponents and which positions people reach.

A random assignment also introduces needless variation. Imagine replacing every player's estimate with their group's mean. For squared loss, randomly distributing weights around that mean adds a predictable penalty. Within rating bands this accounts for .000855 of the .001070 gap between shuffled and correctly matched weights, about **80%**. Beating a shuffle leaves open the practical question of whether to estimate a weight at all.

Against fixed ½ the personal adjustment changed mean loss by **−.000076** (paired 95% interval −.002322 to +.001911). The fixed value did better for 18 of 32 players. The personal adjustment also changed the average within-player ranking AUC by −.0016 (−.0034 to +.0001). AUC counts how often an error outranks a sound decision, giving half credit for ties. Neither comparison establishes a useful advantage or equivalence.

## Would a player get a different question?

The forecast check above includes openings and all eligible turns. For a separate exercise replay we dropped plies outside 9–160. We kept the first occurrence of each position on that player's turns across all 12 games. We shortlisted up to four turns by the smallest fraction of listed sound moves among legal moves, breaking ties by earlier ply.

With multiple choices we scored only turns that had a listed error. The highest positive score won, keeping the first turn on ties or if no score was positive. Both rules would use 461 forecasts in total. Four of 128 games had no offer. On the 124 offers the two rules agreed 119 times. The five differences came from five different accounts.

| Rule | Errors | Mistake or worse |
| --- | ---: | ---: |
| Listed errors alone | 50 | 28 |
| Fixed ½ | 57 | 34 |
| Player's own earlier games | 58 | 34 |
| Rating band estimated on development players | 58 | 34 |

These are historical depth-10 reviews with a repeated-position exclusion across games. The native search judged the recorded moves after selection. The counts describe a small, exploratory replay. No one attempted these exercises. They cannot tell us whether players would repeat a choice, revise it or learn from it.

## How to read the checks

This analysis reuses the [repeat-player sample and labels](../selection/METHODS.md). It was developed after the original findings. We first explored the comparison using the earlier aggregate ledger and then checked it on the original local evaluations. It supplies no independent replication. All comparisons are descriptive.

- **History.** Among previously unseen turns in games 1–8, the 16 development players made 889 moves outside the saved list. The depth-10 grader marked 484 as errors. For a test player with `e` such errors in `n` unlisted choices, the weight is `(e + 12 × 484/889) / (n + 12)`. Across the 32 test histories there were 1,805 unlisted moves. The rating-band control pools unlisted choices from the four development players in each band. Bands use the median rating in the first eight games, cut at 1200, 1500 and 1800.
- **Labels.** An error means Inaccuracy, Mistake or Blunder. The separate native Stockfish 17.1 judge used 180,000 nodes per nonterminal position. The [appendix](TABLES.md) also shows the original Stockfish 18 Lite depth-10 labels. The engines share ancestry and grading thresholds. One history overlapped game nine by timestamp. Removing it changed the native personal-minus-half difference to −.000160. Requiring a reviewable turn after move four in every history game as well left 27 accounts and a difference of −.000933.
- **Uncertainty.** We took 20,000 paired bootstrap samples of 32 accounts with replacement, seed 217, using the first cumulative probability reaching each central 95% endpoint. The two contrast lists for each judge are independently sorted and rounded to ten decimals. They retain no link to an account, rating band, game or one another. The intervals condition on the development weight and engine evaluations. They do not adjust for multiple comparisons.
- **Shuffles.** The exact mean over permutations includes possible self-matches. For each shuffle scheme and judge we sampled 200,000 permutations without replacement within a draw, seed 217. The reported lower-tail frequency is `(draws as good or better + 1) / 200001`. These are reference distributions under exchangeability, a strong assumption about players with different backgrounds. The test compares one history statistic with its reassignment. It cannot establish a causal effect of personalization.

### Why a shuffle costs more than using the mean

Write the score as `L + wU` where L is the probability on listed errors and U the omitted probability. For recorded label Y the average squared loss at a common weight is a quadratic.

```text
Loss(w) = A + Bw + Cw²
A = average of (L − Y)²
B = average of 2U(L − Y)
C = average of U²
```

Average within account first, then across accounts in a group. For a random weight W assigned independently of the recipient's outcomes, expected loss is the loss at the mean weight plus `C × variance(W)`. This expectation holds for each recipient in a permutation even though the assignments are dependent. The ledger stores the three coefficients and the first two weight moments by band. The scorer can therefore recover both exact shuffle means and both penalties without any individual weights.

## Reproduce

From this directory, Python 3.11 or later can run the local check with no downloads.

```sh
python3 -B score.py --check
python3 -B score.py
```

The check regenerates the tables and intervals, verifies counts and file hashes, and computes the exact shuffle means from the aggregate moments. The simulation tail counts and subset results require the original evaluations for a full rebuild.

For that optional route, follow the [selection rebuild](../selection/rebuild/README.md) through the review generator, then run the native checker with the `repeat` argument. Keep the intermediate files in a private scratch directory. Only `sample.json`, `grades.jsonl`, `prior.jsonl` and `independent-test.jsonl` are needed here. The original run used Python 3.12.14. From this directory run the following commands, with `WORK` set to that scratch directory.

```sh
python3 -B rebuild.py "$WORK" > "$WORK/matching.json"
python3 -B score.py --evidence "$WORK/matching.json" > "$WORK/matching.md"
diff -u TABLES.md "$WORK/matching.md"
```

The [rebuild script](rebuild.py) recomputes the player weights and all 1,024 donor–recipient comparisons per judge from the recorded turns. It emits aggregate moments, counts and anonymous differences only. The score matrix and individual histories stay local.
