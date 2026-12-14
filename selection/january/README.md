# How much should the moves outside the list count?

[Earlier studies](../README.md) · [Frozen protocol](frozen/PROTOCOL.md) · [Tables](TABLES.md) · [Reproduce](REPRODUCE.md)

**Giving some weight to the moves missing from a saved review found 37 more errors in 768 games.** That is about one extra discovery per 21 games. The change met all three criteria for trying the rule in a practice picker. We have yet to test whether anyone learns more from the resulting questions.

## One change to the score

Stockfish shows up to five moves. Maia-3 forecasts what a person might play across **all** legal moves. A turn can look safe to the current picker even if people often play something outside those five.

For each game, shortlist up to four turns with the smallest number of listed Best or Good moves divided by the number of legal moves. Both rules choose the highest-scoring turn on this same shortlist.

- **Listed** adds up Maia's probabilities for listed errors.
- **Weighted** adds 54.4% of the probability on unlisted moves to that score. In the [development histories](../METHODS.md), 484 of 889 unlisted moves were errors at depth 10. We used that fraction unchanged.

For example, a turn with 20% on listed errors and 40% outside the list scores 41.8% under the weighted rule. It now outranks a turn with 35% on listed errors and 5% outside. These scores rank positions. Interpreting 41.8% as a particular player's chance of making a mistake would require calibration.

We froze the [plan and runner](frozen/LOCK.sha256) locally before searching the new games. There was no external registration. We implemented the selection rules independently, using the application's Stockfish 18 Lite at depth 14 for the saved review. After selection, a separate native Stockfish 17.1 search at 180,000 nodes judged the recorded moves. The engines share ancestry and the same grading thresholds. Each turn's score uses only information available before that move. Earlier choices still shape which positions arise later in the finished game.

## What changed in the same games?

| Recorded error | Weighted | Listed | Only weighted | Only listed | Difference in percentage points (95% interval) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Inaccuracy or worse | 472 (61.5%) | 435 (56.6%) | 62 | 25 | +4.82 (+2.47 to +7.16) |
| Mistake or worse | 334 (43.5%) | 307 (40.0%) | 56 | 29 | +3.52 (+1.17 to +5.86) |

The rules chose the same turn in 576 games and different turns in 190. Two games had no eligible turn and counted as zero for both. For context, taking the first turn on the shortlist found 324 errors. Drawing uniformly from all eligible turns in each game found 194.

The [paired bootstrap](REPRODUCE.md) resamples games within each rating band. The planned criteria required an estimated error gain of at least three points, a lower bound above zero and a severe-error lower bound above −3. The first interval still allows a gain smaller than three points.

Where did those 37 discoveries come from? The weighted rule found 206 errors where the recorded move was outside the list, up from 140. It found 266 on listed moves, down from 295. The shift toward unlisted moves helped overall. The picker still missed some errors its predecessor would have found.

## Is the extra work worthwhile?

The weighted rule used 3,012 forecasts against 2,826 for Listed. The difference arises when the list contains no errors. Listed knows that score is zero without asking Maia.

A planned alternative kept the zero shortcut and otherwise used the weighted score. With **the same 2,826 forecasts as Listed**, it found **471 errors and 337 severe errors**. Against this alternative the full weighted rule gained seven discoveries and lost six. Giving every unlisted move full weight found 465 errors and 335 severe errors. These descriptive comparisons leave the best weight and the value of those 186 extra calls open. The shortcut is worth including in a learner trial.

## Who does this cover?

We drew one game per focal account from [January 2013 rated Lichess games](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst), released under [CC0](https://database.lichess.org/). Of 121,332 games, 38,332 passed the initial filters. Excluding any username, game ID or normalized movetext shared with the [entire earlier mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212) left 34,663. All 1,536 selected accounts were distinct. Different accounts may belong to the same person. Overlap with Maia's training data is unknown.

We took 192 games per rating band and supplied both players' ratings. Reweighting to the archive's eligible game sides gives +6.10 points for errors. That changes only the rating mix. One historical month cannot represent today's players.

The clocks meet the modern rapid criterion, yet the event tags say Classical. A [blank app profile](REPRODUCE.md#why-the-1500-comparison-matters) would use 1500 for both sides. With that fallback, Weighted found **466 errors against 430** for Listed, a descriptive gain of 4.69 points (95% interval 2.34 to 7.16).
