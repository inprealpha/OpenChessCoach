# Evidence from the smaller studies

These experiments separate four questions. Does player history help predict an action? Can a search find a useful earlier case? Can a private notebook recover a fact? Can the system safely revise a lesson? The first two use public chess data. The last two use fictional records. None measures learning in people.

## 1. Will this player make a particular choice?

The [January 2013 Lichess standard rated archive](https://database.lichess.org/#standard_games) contained 121,332 games. A total of 109,757 games qualified. We required both ratings, usable account references, standard starts, at least 16 plies and a clock estimate of 60–2,700 seconds including 40 increments. The length requirement selects surviving games. January 1–14 supplied 49,229 games for a fixed population forecast. January 15–31 supplied 60,528 games for evaluation. Personal histories updated only after each UTC date was fully scored. The archive order breaks within-day ties for the last recorded choice.

The population estimate conditions on legal position, rating band and speed. It smooths sparse cells toward board counts and then toward legal frequencies for that color and turn. It is a simple statistical baseline. It uses neither Stockfish nor Maia. A repeated board matches placement, mover, castling and legal en passant on a prior date. “First turn” means White’s first move or Black’s reply to White’s first move. “Fourth turn” uses the equivalent definition.

Each table cell gives **top-choice accuracy and mean log loss in bits**. Higher accuracy and lower loss are better. Log loss penalizes assigning very little probability to what the player actually did.

| Method | Repeated first turns, 108,155 decisions | Repeated fourth turns, 38,239 decisions |
|---|---:|---:|
| Population | 54.6% / 2.082 | 53.4% / 2.197 |
| Last matching move with 35% population weight | 81.0% / 1.176 | 71.8% / 1.633 |
| Same-board counts with four prior observations | 83.2% / 0.831 | 71.3% / 1.563 |
| Only the last four observations | 82.6% / 1.108 | 71.3% / 1.606 |
| Counts with a seven-day half-life | 82.7% / 0.876 | 67.1% / 1.690 |

The choice of denominator matters. Across repeated first turns, **the last matching move won when each of 2,307 accounts received equal weight**. It reached 79.1% accuracy versus 77.8% for smoothed counts. Counts won when frequent players contributed more decisions. With exactly one previous observation the last move reached 69.5% versus 58.3% for counts. With at least five previous observations, counts reached 84.9% versus 82.1% for the last move. See [all groups](results/forecast-results.json).

### Transfer to unfamiliar boards

There were 69,374 fourth turns across 1,931 accounts with no matching board on an earlier date and at least four earlier same-color games. Pooling the player’s earlier same-turn moves across boards and restricting them to legal choices dropped accuracy from 31.8% to 26.0%. Log loss rose from 3.619 to 3.928 bits.

A broader target was **whether the player would castle by their eighth move**, forecast before move four and including that move. This is an observable five-turn action window. It cannot reveal whether castling was the player’s plan. The baseline logistic model used the board, castling obstacles, color, rating and speed. An adjustment added the player’s sum of observed minus predicted castling outcomes on earlier same-color games, divided by the number of such games plus eight.

| Castling forecast on those 69,374 decisions | Accuracy | Log loss, bits | Brier score |
|---|---:|---:|---:|
| Board, rating and speed | 74.9% | 0.749 | 0.1721 |
| Last same-color result with 35% baseline weight | 67.8% | 0.946 | 0.2243 |
| Player adjustment | 77.4% | 0.693 | 0.1560 |

The gain was 2.47 percentage points, with an approximate 95% interval of 2.03–2.92 points clustered by account. Gains appeared in all three rating groups. Below 1,400 accuracy moved from 82.6% to 84.1%. At 1,400–1,699 it moved from 75.4% to 77.9%. At 1,700 or above it moved from 68.5% to 71.5%.

After the deployed study exposed a [parser problem](maia.md), we separately removed terminal annotation symbols in the January data and reran this analysis. It recovered 187 games, yielding 109,944 eligible. First-turn count accuracy was 83.16%, fourth-turn last-move accuracy was 71.83% and the castling gain was 2.46 percentage points. The original tables and later historical slices retain their original parser. [January parser check](results/historical-parser.json)

### A challenge to the failed move-count approach

Some moves occur often because the player keeps reaching boards that favor them. We therefore tried adjusting the current legal population probabilities by how often the player used each move **relative to their opportunities**. For each legal move, let **O** count observed plays in the player’s earlier same-side fourth turns. Let **E** sum the population probability of that move over those same positions. An unavailable move contributes zero. Multiply the current legal prior by `(O + 1) / (E + 1)` and normalize. A cautious variant takes the square root of the multiplier and clips it to 0.5–2.

After the January result, these calculations were fixed for two other archive slices. The January 1–14 histories and population model remained frozen. Each slice used the first 20,000 source records, retaining new fourth-turn positions with at least four same-color observations from the January history.

| Forecast | March 2013, 12,316 decisions | May 2013, 8,499 decisions |
|---|---:|---:|
| Population | 34.3% / 3.403 | 32.8% / 3.600 |
| Raw counts from other boards | 28.5% / 3.722 | 24.3% / 4.001 |
| Observed-to-expected adjustment | 38.8% / 3.140 | 36.2% / 3.366 |
| Cautious adjustment | 37.2% / 3.236 | 35.0% / 3.446 |

The account-clustered 95% intervals for the untempered accuracy gains were 3.51–5.56 points in March and 2.28–4.52 in May. The earlier statistical prior leaves ample room for improvement. This finding motivated a [separate frozen experiment](frozen/PROTOCOL.md) using the deployed Maia-3 model. [Full transfer results](results/transfer-results.json)

### How long can the evidence remain useful?

We froze both histories and population parameters on January 14, 2013 and examined the first 20,000 archive records in each later month below. Only returning accounts contributed. No intervening games were used.

| Evaluation month | Repeated first-turn sample | Population → same-board counts | Unseen fourth-turn sample | Castling baseline → adjustment |
|---|---:|---:|---:|---:|
| February 2013 | 23,070 | 54.8% → 82.7% | 16,088 | 74.4% → 77.4% |
| April 2013 | 13,048 | 55.8% → 81.2% | 9,472 | 74.1% → 76.7% |
| July 2013 | 6,340 | 54.7% → 74.8% | 4,747 | 74.0% → 76.9% |
| January 2014 | 2,516 | 49.8% → 78.3% | 1,920 | 73.7% → 75.5% |

A rule devised after January used the last matching move for one observation and counts thereafter. It improved first-turn accuracy over counts by 0.2–0.5 points across these four samples. The one-year castling gain had an interval spanning zero, from −0.42 to +4.07 points. The surviving cohorts differ, and an account is an imperfect proxy for a person. These comparisons cannot determine an optimal retention period. [Full horizon results](results/distant-results.json)

## 2. Which old position resembles this one?

We took 4,800 distinct mover-normalized positions from 5,000 anonymous Lichess CC0 puzzles, applying the initial opponent move and checking the legal continuation. The first 3,000 formed a simulated archive, 600 served as validation and 1,200 were held out. Current tags were hidden. A match required any shared tag among fork, pin, skewer, deflection, discovered attack, defensive move, hanging piece, back-rank mate, advanced pawn and sacrifice. A total of 578 held-out queries had at least one such tag.

Each cell gives **a match in first place and at least one match among three** on those 578 queries. The line condition adds at most five plies from a known solution. This favorable retrospective setting presumes analysis already exists. It gives no permission to reveal an exercise answer.

| Method | Board alone | Board and line |
|---|---:|---:|
| Uniform sampling without replacement, expected | 8.5% / 22.8% | Same |
| Piece-square overlap | 13.0% / 34.3% | Same |
| SQLite FTS5 BM25 on a generated description | 15.2% / 35.6% | 19.0% / 33.7% |
| MiniLM vector on that description | 18.2% / 36.5% | 33.0% / 55.5% |
| Sparse geometric and move features | 15.2% / 33.6% | 47.9% / 70.2% |
| Prior tags plus a classifier on MiniLM vectors | 40.8% / 52.8% | 48.4% / 58.7% |
| Prior tags plus a classifier on sparse features | 52.9% / 62.3% | 77.5% / 79.8% |

No memory returned nothing. The fixed last three cases scored 0.0% / 51.9% because the last had none of the ten tags and the others included common ones. The archive order has no chronological meaning. The last two methods received additional supervision from past labels. They predicted a tag, then fetched the last three cases carrying it. The best explicit tag prediction rate was 75.3%. Shared secondary tags can make a retrieved example score higher than the tag prediction.

A release rule selected the highest validation coverage reaching 80% first-place precision with at least 30 accepted cases. Only sparse classification with the line qualified. It offered 315 comparisons across **all 1,200 queries**. Of those, 249 shared a tag, or 79.0% with a Wilson 95% interval of 74.2–83.2%. It offered 39 comparisons on queries without any of the ten tags. On the named topic alone it found a matching first case for 80.0% of fork queries and only 18.5% of deflection queries. Automatic puzzle tags are noisy. A shared tag provides no evidence that two mistakes had the same cause.

The dense archive required 4.61 MB for vectors plus a 22.97 MB model. Warm median line-query embedding took 8.13 ms and the exact cosine lookup 0.17 ms. Sparse line lookup used 0.86 MB of sparse arrays and 0.22 ms median. These exclude source preparation and storage. [Case metrics](results/cases-results.json) · [Uniform control](results/controls-results.json)

### Must the classifier learn from the player’s records?

A small casebook offers fewer possible comparisons. We reran the known-line test with the first 2,000 cases reserved for a shared classifier. We drew 20 nested random histories from the remaining 1,000 cases, preserving the same 600 validation and 1,200 test queries. These are simulations of a player’s private archive using public puzzle data. The measured histories are neither independent people nor a fresh test set.

For each classifier, predict a theme and retrieve the most recent matching case from the small history. If no such case exists, count a miss. The first column gives the ceiling for any retrieval method under this shared-label test. All percentages give the mean across histories on the 578 queries that have a target theme.

| Prior cases | A match exists | Sparse nearest | Classifier trained on private cases | Shared classifier and local index | Shared and private cases trained together |
|---|---:|---:|---:|---:|---:|
| 12 | 57.7% | 14.4% | 30.9% | 39.0% | 39.2% |
| 24 | 79.4% | 17.5% | 33.5% | 55.0% | 55.3% |
| 72 | 96.2% | 27.2% | 47.4% | 68.6% | 68.9% |
| 256 | 100% | 34.8% | 61.4% | 72.5% | 73.5% |
| 1,000 | 100% | 41.3% | 71.1% | 71.9% | 76.6% |

We added the last column after seeing the first comparison. At 24 records, including the private examples in training changed the first-hit rate by just 0.32 percentage points. At 1,000, training together added 4.76 points. The shared model uses many more labeled examples than the early private models. All examples come from the same source, which favors transfer. A player’s own game reviews may pose a harder problem.

Next we calibrated the shared classifier to offer comparisons only above the most inclusive threshold that correctly **named** the theme on at least 80% of 30 or more validation offers. It met that target on 64 of 80. With 24 private cases, the rule made an average of 138 offers across all 1,200 test queries. The named theme matched 84.5% of offers. It covered just 20.1% of the 578 target queries with a correctly named comparison. Its main limitation is silence.

Start with common chess analysis and a small local index. A new case is immediately usable. Removing it requires updating the index and its dependent suggestions. The shared weights never learn from it. [Small-casebook code](bench/portable.py) · [Coverage and variation across histories](results/portable-results.json)

## 3. Can the coach find a personal note?

The fictional English journal contains 32 facts and 32 intentionally tempting word-overlap distractors. Each fact has a direct and indirect question. A further 16 questions have no answer in the notebook. These author-written stress cases represent a specific ambiguity pattern.

| Retrieval method | Direct first / first three | Indirect first / first three | Candidates for unanswered questions |
|---|---:|---:|---:|
| No memory | 0 / 0 | 0 / 0 | 0 of 16 |
| Latest notes | 0 / 1 | 0 / 1 | 16 of 16 |
| FTS5 with English stemming | 31 / 32 | 0 / 3 | 15 of 16 |
| MiniLM | 32 / 32 | 7 / 19 | 16 of 16 |
| Reciprocal rank fusion | 32 / 32 | 0 / 8 | 16 of 16 |

Removing the distractors raised first-place indirect recall to 18 of 32 for MiniLM and 3 of 32 for FTS5. For a question about a doctor’s explanation, the nearest note said only that a headache led the player to skip a second game. Returning a candidate measures retrieval. No language model was asked to turn it into an answer. [Journal results](results/journal-results.json) · [Control](results/controls-results.json)

## 4. Can the coach revise a lesson?

A fictional rapid-game history included assisted solves, duplicates, an unrelated batch, successful defenses, an edited explanation, a corrected cue, coaching pause, withdrawal and expiry. One toy policy used the last six eligible distinct days in an 84-day window. Its expected actions and evidence references were manually specified. All strategies shared access checks.

| Method | Expected action | Action, counts, sources and report |
|---|---:|---:|
| No retained evidence | 3 / 21 | 3 / 21 |
| Last 32 events, then filter | 11 / 21 | 10 / 21 |
| Indexed source query | 21 / 21 | 21 / 21 |
| Revision-bound materialized brief | 21 / 21 | 21 / 21 |

The tests passed 38 additional checks spanning permissions, mutation, stale requests and withdrawal. A separate [sequence of 256 edits](results/lifecycle-results.json) checked 303 vault states against an independent source list. It distinguished excluding a game from coaching, restoring it, erasing an explanation alone and withdrawing a game. Across two connections and eight reopens, 193 pending answers lost authorization, 63 no-op edits preserved it and all 38 attempted reimports of withdrawn roots failed. These tests measure conformance to a proposed policy. They establish no teaching advantage.

### A record name should never decide a lesson

The [first version](results/replay-first-per-day.json) kept one row per date and broke ties by its source reference. A [separate challenge](bench/day_conflict.py) recorded two days with misses, followed by a date containing both a miss and a successful defense. Swapping the two reference names changed the suggestion from another practice question to a transfer check. The original 21-step test missed this flaw.

The revised policy preserves the two outcomes separately. If the latest qualifying day is mixed, it suggests a comparison. A mixed date cannot count as a clean retest. The [eight tested combinations](results/day-results.json) of naming, import order and withdrawal all gave a comparison and then recomputed the appropriate next action after removal of one source. The original 21 steps and 38 additional checks still passed.

A 100,000-row synthetic in-memory SQLite store used 14.52 MB of logical pages. With the revised rule over 200 warm queries, median / p95 times were 0.0241 / 0.0268 ms for indexed reads and 0.0086 / 0.0110 ms for cached reads. These times exclude disk, encryption, engine search, network and text generation. A six-date brief used 132 o200k tokens, six typed rows 260, the latest 32 rows 1,405, and all 53 rows in that snapshot 2,323. The compact brief contained local references. These are counts of the memory payload alone.

### A deleted row can still have readers

On SQLite 3.53.1, a unique test word no longer matched any current full-text query after deletion in every configuration. Counting its literal bytes in a closed database file found three copies with both protections off, two with only SQLite secure deletion enabled and zero with both SQLite and FTS5 secure deletion. In a separate write-ahead-log test with both protections enabled, an open reader and an old backup each returned the deleted word. The log still contained it twice. A truncating checkpoint remained blocked until that reader closed. These byte checks cannot certify erasure.

### Even an unplayed move leaves evidence

In a [separate executable example](bench/residual_ledger.py), the player never castled. Two synthetic games contributed an expected 0.9 castles under fictional baseline probabilities. The new forecast was 31.7%. Removing one game changed the forecast to 47.7%. Removing both restored 55.0%. A correction to the player’s explanation left the move counts untouched. Mixing incomplete model versions triggered an unadjusted fallback. [Replay results](results/replay-results.json) · [Forecast deletion check](results/residual-results.json)
