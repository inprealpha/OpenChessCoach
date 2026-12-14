# Reproduction and evidence guide

## Local checks

The supplied examples and tests use `chess==1.11.2`. The research run used CPython 3.12.14, Stockfish 17.1, one engine thread and 16 MiB of hash. No weights, engine executable or third-party libraries are bundled.

```bash
python3 -m pip install -r requirements.txt
python3 -m unittest -q test_coach
python3 coach.py verify
python3 transfer.py verify
python3 validate.py --engine /absolute/path/to/stockfish
```

The first three checks require no engine. The last command reruns every published branch at completed depths 12 and 15 and verifies a known bad alternative is withheld. A different engine version, network, platform or binary may change centipawn scores and fail the exact score check. The legal checkmate and escape tests do not depend on Stockfish.

The [validation record](results/validation.json) reproduced every released defense, escape and score under the tested engine. Finite-depth scores can change under deeper search.

## Full historical comparison

Get [January](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst) and [February](https://database.lichess.org/standard/lichess_db_standard_rated_2013-02.pgn.zst) from the [Lichess open database](https://database.lichess.org/). These standard rated game archives are released under CC0. The runner validates their SHA-256 digests before working. Use a new local output directory. It will contain intermediate observations in `local` and aggregate reports in `results`.

```bash
python3 -m pip install -r requirements-research.txt
python3 reproduce.py january.pgn.zst february.pgn.zst run \
  --engine /absolute/path/to/stockfish
```

Add `--tokens` to repeat the optional token measurement. Tiktoken may need to obtain the public `o200k_base` encoding on first use. There are no API or model requests. The large run takes considerably longer than the lesson demo. It reads 245,293 archive records across both files. The original January extraction took about eleven minutes on a shared CPU. February extraction and attachment took about eight. Wall time depends on load, and some matrix and engine stages add minutes.

Do not publish the local intermediates. They contain public game positions, temporary numeric player links and move histories. The shared package contains aggregate results, selected public examples and source. The local memory replay also writes an example sequence from one account. The public [memory results](results/memory.json) omit that sequence and its selection note. The public demo prints aggregate counts instead. Those examples omit account names. A position from an open archive may still be searchable.

## Design and time split

The design record is in [PLAN.md](PLAN.md). It was created after inspecting the first 1,000 January games. The [follow-up plan](SECOND_STUDY.md) records why a second month was used. The [retrieval plan](RETRIEVAL_PLAN.md) fixes the comparison of the six January lessons with February cases. The authors did not independently register these design notes.

* `extract.py` reads the archive's one-line PGN movetext. It discards comments and inline punctuation, excludes correspondence and selects the first qualifying position per side. `history.py` removes repeated positions within each person using board state, turn, castling and en passant information. It reconstructs the two preceding legal plies. `february.py` uses the same logic with separate local player IDs.
* The eligibility screen uses plies 7 through 101, at least 10 men, no check, at least four legal options and a material deficit of at most three points. A hypothetical pass clears the en passant right. It must expose a legal enemy mate in one. At least one legal move must allow mate in one and at least one must avoid all such mates. The pass is never offered. The first qualifying position is identified without consulting the played choice.
* `exact.py` accelerates checking-move generation for the full archive. `audit.py` compares that implementation with brute-force legal moves. The independent audit includes castling, promotions, en passant, a discovered check, pawn pushes, check evasions, random play and all immediate continuations from a random sample of 350 archive decisions.
* Fit on the spillover and January 1–15, calibrate combined models on January 16–18, select configurations on January 19–21 and evaluate on January 22–31. These blocks contain 16,070, 2,871, 3,328 and 10,889 decisions. In the final block 976 players had also appeared during fitting. This comparison tests prediction on later games. Performance for wholly new players remains uncertain.

## What the models do

`matrix.py` receives a position, two prior plies, rating and speed. The feature function receives neither an identity nor the played move. It computes alternatives, legal refutations and all candidate features before a separate step finds the observed choice. January had 1,097,970 candidate moves.

`compare.py` fits a histogram gradient-boosted position classifier, a ridge-regularized conditional logit over the legal moves, a calibrated combination and a shrunk personal correction. The move distribution is normalized separately on each board. Summing the probabilities of moves that allow mate gives a risk estimate. The player correction uses earlier forecast residuals with fixed shrinkage. The comparison includes deterministic placebo flags, constant prevalence and personal-rate baselines.

`moves_study.py` adds a stronger control. It generates conjunctions of two to four primitive predicates, drops those with fewer than 80 activations, merges identical activation sets and selects six by absolute training residual scaled by approximate variance. It then fits the same kind of choice model with these six flags. The automatic selector considered 236 distinct combinations. Both temporal tests use the same fixed January fits. The [runner](reproduce.py) generates `coefficients.json` and `move_models.json` in its local results directory. This release omits the fitted parameter files.

Direction checks compare the number of times any qualifying move was selected with its predicted count from the component model. They include safe moves. The separate `targets` tables examine only flags whose corresponding move would allow mate. A board can contribute to several conditions. The model fitting permits either coefficient sign. It does not force the agent's predicted direction to be true.

Differences in mean log loss are in natural units. For the reported intervals, 3,000 paired resamples draw players with replacement and retain their full set of tested decisions. That preserves within-player dependence in a month. Opponents, repeated openings and related positions can still generate dependence. These intervals do not incorporate repeated searches across possible hypotheses.

## Branch construction and reuse

`siblings.py` first checks whether Stockfish sees a playable defense in the game. The source and counterpart must avoid forced-mate evaluations and score at least −120 centipawns for the learner under the screen. A proposed action may trail the top move by at most 75 centipawns. The altered opponent move must be within 200 centipawns by comparing opposite-perspective estimates on adjacent positions. All are explicit engineering thresholds. They do not prove an opponent would select a move.

For each policy the maximum is three screened alternatives per eligible original. Initial budgets are 3,500 and 18,000 nodes. The shallow ordering uses up to 3,500 nodes. The hybrid can add a second 3,500-node search among candidates retaining the reply. The matched-cost control uses 7,000 nodes on the same sources and the ordinary budget elsewhere. The six simulated policies share cached measurements. Total worker time is not latency per policy.

The actor check rejects coordinate collisions and requires an unchanged target and a check in both branches. `release.py` and `certify.py` rerun every matched candidate at completed depths 12 and 15. The six packaged lessons are selected examples from January, including two pilot boards. Their additional release condition is a unique king escape and a single other attacker covering that destination on the mating board. The comparison tables count all deep-screened exact-reply pairs, including those with more than one legal escape. A narrower exercise is only offered when its own witness exists.

`retrieval.py` derives roles from legal move generation. It verifies that the original checking move is a direct single check, the apparent king answer is pseudo-legal, and one other piece attacks the destination when the king leaves its starting square. The chosen library match keeps the type of king action, checking piece type and guarding piece type. `overlap.py` compares those matches with generated pairs by common source position and played action. `transfer.py` verifies one selected later game for each of four different matching cases.

## Limits

The archives predate modern interfaces and rating pools. They lack the user's thought process and reliable per-move clock information for this purpose. A local legal threat is only one family of chess problems. The source screen cannot distinguish distraction, time pressure, a lost strategic position or a conscious gamble. The study did not measure human preference, retention, ratings or the impact of an intervention. No live language model was benchmarked. The recorded choices and prompts are examples produced by the designing agent.
