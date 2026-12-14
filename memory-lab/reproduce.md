# Reproduce and audit the memory experiments

The [smaller-study tables](evidence.md) are backed by the scripts in [bench](bench/) and the machine-readable outputs in [results](results/). The separate [deployed Maia-3 experiment](frozen/README.md) has its own protocol, lock file and launcher. Do not interpret the synthetic smoke run as a performance estimate.

For a quick offline check from this directory, run `python3 -B bench/audit.py`. It uses the standard library to verify [code and data hashes](SHA256SUMS), shared archive windows, puzzle data hashes, numerical consistency, lesson arithmetic and local links. It does not run the engines or establish that the underlying data collection is unbiased.

## Local setup

The recorded run used Python 3.12, SQLite 3.53.1 with FTS5, one CPU core and the pinned [Python packages](bench/requirements.txt). SQLite 3.42 or later is required for the test that combines both secure-deletion settings. Earlier SQLite builds skip part of the retention experiment. Use a new folder for reruns.

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r bench/requirements.txt
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
mkdir -p rerun
python3 bench/verify_case.py
python3 bench/lesson_trial.py --out rerun/lesson-results.json
python3 bench/replay.py --out rerun/replay-results.json
python3 bench/day_conflict.py --out rerun/day-results.json
python3 bench/replay.py --first-per-date --out rerun/replay-first-per-day.json
python3 bench/residual_ledger.py --out rerun/residual-results.json
python3 bench/adapt_guard.py --out rerun/adapt-results.json
python3 bench/binding.py --out rerun/binding-results.json
python3 bench/blind.py --out rerun/blind-results.json
python3 bench/lifecycle.py --out rerun/lifecycle-results.json
python3 bench/cost.py --out rerun/cost-results.json
python3 bench/journal.py --out rerun/journal-results.json
python3 bench/cases.py --out rerun/cases-results.json
python3 bench/portable.py --out rerun/portable-results.json
python3 bench/controls.py --out rerun/controls-results.json
```

The preceding commands run without external lookups after setup. The JavaScript arithmetic benchmark in cost.py also requires Node, tested with Node 24.22.3. The dense methods and token counts are optional. The next commands download a public vocabulary and quantized model. Text stays local. The program verifies the weights and vocabulary by SHA-256 digest. The MiniLM adapter uses an ASCII WordPiece implementation for the included ASCII descriptions and attention-masked mean pooling, followed by normalization. Quantized inference and timings can vary by CPU and runtime.

```bash
python3 bench/dense.py rerun/model
python3 bench/journal.py --model rerun/model --out rerun/journal-results.json
python3 bench/cases.py --model rerun/model --out rerun/cases-results.json
python3 bench/controls.py --model rerun/model --out rerun/controls-results.json
export TIKTOKEN_CACHE_DIR="$PWD/rerun/bpe"
python3 bench/replay.py --tokens --out rerun/replay-results.json
```

The optional token counts use `o200k_base`. If its usual distribution endpoint is unavailable, running `(cd rerun && python3 ../bench/tokenizer.py)` reconstructs the same vocabulary from the public tiktoken npm package. It checks the package integrity and the official vocabulary digest. Repeat the last command above.

## Public game data

The following scripts read the [Lichess standard rated CC0 database](https://database.lichess.org/) into process memory. They temporarily link players using public account labels. Only aggregate results are saved. Each script reads the January 2013 archive. Later windows use the first 5 MiB of each named archive, with checks for the expected SHA-256 digest and row count. The four commands use about 103 MB of network traffic together.

```bash
python3 bench/forecast.py --out rerun/forecast-results.json
python3 bench/distant.py --out rerun/distant-results.json
python3 bench/transfer.py --out rerun/transfer-results.json
python3 bench/historical_parser.py --out rerun/historical-parser.json
```

The old population model uses empirical legal move frequencies by color and turn with one count of smoothing for each legal move. Position counts receive four of those prior observations. A cell defined by exact position, rating and speed receives 20 observations of that position estimate. Ratings split at 1,400 and 1,700. Speeds split at 180 and 480 seconds. Cluster intervals are normal approximations using paired differences grouped by account, with a finite-cluster correction. They do not adjust for the number of exploratory comparisons.

The [frozen anonymous puzzle file](bench/cases.json.gz) holds the first 5,000 records from the December 1, 2026 Lichess CC0 puzzle export, retaining only FEN, UCI sequence, tags and puzzle rating. The file contains no puzzle IDs, game links or account names. The tactical archive discards duplicated normalized position keys and uses the first 4,800 distinct boards. Automatic labels are incomplete. A missed label can still hide an instructive analogy. Board-only geometric cues, including a count of adjacent unattacked squares, are retrieval features and should never substitute for a legal-move check.

## Deployed forecast files

The [original protocol](frozen/PROTOCOL.md) and [separate follow-up](sensitivity/PROTOCOL.md) use the actual application’s model. Run each in its own directory as described by its README. Their numerical totals and paired comparisons can be independently checked with `python3 bench/check_trial.py PATH_TO_AGGREGATE`. Add `--synthetic` to check a smoke output. The separate parser diagnostic uses the first verified compressed frame for each original source month and inspects only syntax.

```bash
python3 bench/annotation_audit.py --out rerun/annotation-results.json
```

The two post hoc [rehearsal comparisons](rehearsal.md) only need the original private study checkpoints. They emit aggregate results. Exact replay uses python-chess, and the sequential mixture needs only the Python standard library. After running the full trial, replace `trial-out` with the appropriate private directory. The exact replay publishes only counts for the turn partition because an individual cell contained a single decision.

```bash
python3 bench/blend.py trial-out > rerun/blend.json
python3 bench/exact.py trial-out > rerun/exact.json
python3 bench/check_trial.py trial-out/aggregate.json.gz --blend rerun/blend.json --exact rerun/exact.json
python3 bench/combine.py trial-out/aggregate.json.gz rerun/exact.json > rerun/combined.json
```

To inspect the supplied aggregates individually, run the following from the appendix folder.

```bash
python3 bench/check_trial.py results/maia-frozen.json.gz --blend results/blend-frozen.json --exact results/exact-frozen.json
python3 bench/check_trial.py results/maia-adjusted.json.gz --blend results/blend-adjusted.json --exact results/exact-adjusted.json
```

To reproduce the paired bootstrap and sign calculation from the aggregate files, use the following command after installing NumPy. The bootstrap is evaluated by convolution, so it needs no random seed.

```bash
python3 bench/shortlist.py results/maia-frozen.json.gz results/maia-adjusted.json.gz > rerun/shortlist-results.json
```

## Why these controls?

* [LongMemEval](https://arxiv.org/abs/2410.10813) separates indexing, retrieval and reading, and tests updates and abstention. This study tests source retrieval and explicit policy transitions without treating retrieval as an answer.
* [Maia](https://arxiv.org/abs/2006.01855) frames human move prediction as distinct from choosing a strong move. [Learning Models of Individual Behavior in Chess](https://arxiv.org/abs/2008.10086) also reports that play style can support identification. Removing account names alone offers limited protection.
* [Chessformer](https://arxiv.org/abs/2605.19091) describes Maia-3. The deployed-model trial uses the exact 5M ONNX application artifact and both player ratings. The older tests have a different statistical baseline.
* [SQLite FTS5](https://sqlite.org/fts5.html), [secure_delete](https://sqlite.org/pragma.html#pragma_secure_delete) and [write-ahead logging](https://sqlite.org/wal.html) describe index retention and outstanding readers. The byte-marker experiment checks specific files and snapshots. It is not a forensic erasure test.
* [MiniLM L6](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and its [quantized ONNX export](https://huggingface.co/Xenova/all-MiniLM-L6-v2) supply one concrete local vector baseline.

These are project-specific experiments, with no independent external registration or human-learning trial. The human-account cohorts, puzzle archive, hand-authored diary and synthetic mutation trace have different denominators. Avoid combining their scores into one measure.
