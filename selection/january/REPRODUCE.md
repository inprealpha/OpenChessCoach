# Reproducing the January comparison

[Study chapter](README.md) · [Frozen plan](frozen/PROTOCOL.md) · [Generated tables](TABLES.md)

## Fast check

Use Python 3.11 or newer in this directory. The scoring path uses the standard library only. It needs no engine, database or network connection.

```sh
python3 -BS score.py --check
python3 -BS score.py
```

The check validates the [file digests](SHA256SUMS), input and executable fingerprints, counts for each rating band, paired discordances, decision rule and generated report. It tests the arithmetic conditional on the [aggregate evidence](evidence.json). Verifying the sample and chess calculations requires the longer route below. The [frozen manifest](frozen/LOCK.sha256) also contains the hashes of two local input files that are deliberately omitted here.

For each band the aggregate records how often the first method alone finds an error, both methods agree, or only the second finds an error. If these counts are P, T and N, one bootstrap draw contributes the polynomial `N + T z + P z²`. Multiply the four band polynomials and raise the product to 192. In the resulting polynomial the coefficient of degree `j`, divided by `192^768`, gives the probability of `j − 768` additional discoveries. This equals an empirical paired bootstrap within bands, without Monte Carlo error. The intervals quantify variation under resampling these games. They do not correct for sampling from one historical site or disagreement between engines.

## Inputs

Use a clean local working directory. Keep source games and intermediate files local. The two downloads appear in the [protocol](frozen/PROTOCOL.md) with their SHA-256 digests.

- Obtain [the January 2013 standard rated archive](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst) from the [public Lichess database](https://database.lichess.org/).
- Obtain [the earlier Lichess mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/blob/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212/games.csv), preserving the original line endings.
- Use Linux x86-64, Node 24, Git, Bash, curl, dpkg-deb and sha256sum. Check out [OpenChessCoach at 992c048](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946), install its dependencies with npm ci and obtain [the pinned Maia-3 5M model](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx). The application includes its single-threaded Stockfish 18 Lite package.
- The launcher downloads [the Stockfish 17-1 Debian package](https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_17-1_amd64.deb), verifies the digest and extracts it in the scratch directory. It reports Stockfish 17.1. If you have the identical native executable, set `OCC_ENGINE` to its absolute path to skip that download. The [runner](frozen/run.sh) verifies both the engine and model.

## Rebuild

Set the absolute paths below and run in this directory. The input preparation requires the optional zstandard package.

```sh
WORK=/path/to/empty/scratch
CSV=/path/to/games.csv
MONTH=/path/to/lichess_db_standard_rated_2013-01.pgn.zst
export OCC_REPO=/path/to/OpenChessCoach
export OCC_MAIA=/path/to/maia3-5m.onnx
export OCC_HOME="$WORK/runtime"

(cd "$OCC_REPO" && npm ci)
python3 -m venv "$WORK/env"
. "$WORK/env/bin/activate"
python3 -m pip install zstandard==0.25.0
python3 -B prepare.py "$CSV" "$MONTH" "$WORK/runner"

bash "$WORK/runner/run.sh" --smoke --workers 2 --out "$WORK/test"
bash "$WORK/runner/run.sh" --workers 4 --out "$WORK/results"

python3 -B collect.py "$WORK/evidence.json" "$WORK/results/january-1-of-1.json.gz"
python3 -B score.py --evidence "$WORK/evidence.json" > "$WORK/TABLES.md"
diff -u TABLES.md "$WORK/TABLES.md"
```

[Input preparation](prepare.py) reconstructs 768 new games with [the fixed sampler](frozen/sample.py). It regenerates the two earlier smoke-test games from the first two records of the 256-game sample using the [earlier cohort code](../rebuild/cohort.py). Game inputs contain only side, ratings, rating band and moves. The original smoke test reproduced all 43 positions before the engine filter, 40 after, both games’ choices under five comparable deterministic rules and all five overlapping native evaluations.

The frozen plan uses “deidentified” to describe the removal of direct identifiers from the input. Move sequences and ratings can still be linked to the public source. Publish only aggregate results.

[The queue](frozen/queue.mjs) uses one to eight workers. Repeat the same command to resume completed games. For two machines, add `--part 1/2` to the full command on one machine and `--part 2/2` on the other. Pass both January packets to [the collector](collect.py) after the output path. The collector rejects smoke data, missing or duplicate assignments and changed study digests. The ledger records the runtime and number of parts. These can differ across replications. A different CPU or inference library may alter close rankings.

[The worker](frozen/worker.mjs) uses no recorded answer to score its own position. It reconstructs every eligible turn from a finished game, so earlier moves do affect which later turns exist. After selecting positions, [the native judge](frozen/native.mjs) grades the recorded moves. Each returned packet contains candidate probability summaries, selected turn numbers and native score pairs. The collector recomputes choices from the supplied shortlists and regrades all native scores. Reconstructing eligibility, the uniform draw and the shortlists requires replaying the underlying games. Only aggregate results are published.

## Verification of the completed run

The original run took 2,697 seconds with four workers using Node 24.22.1. This includes both rating modes, engine reviews and independent grading. The number of forecast calls in the tables measures the work for each rule if run separately. Shared evaluations reduce the actual work across rules.

The collector recovered all 768 assignments and regraded 2,223 distinct turns. A separate replay using the [Python chess library](verify_boards.py) checked all 48,608 plies, the counts of 20,740 positions before engine filtering, the legal move counts on each shortlist and the eligibility of every selected turn under the board rules. This replay can check that each uniform choice is compatible with the seeded index. Verifying its exact index among turns passing the engine filter requires the full run.

```sh
python3 -m pip install chess==1.11.2
python3 -B verify_boards.py "$WORK/runner/input.json" "$WORK/results/january-1-of-1.json.gz"
```

The completed run used one packet. Its SHA-256 was `a1781e8d49cd507dc994bf3faedbd3179d96eeb00ae99f5c8411e41d427a9132`. The [ledger](evidence.json) records a separate execution digest that binds the input, code, protocol, software revision, model and native executable. For an independent numerical check, repeated convolution of the 768 individual three-point bootstrap distributions reproduced the exact integer calculation for both outcomes at both rating settings.

## Why the 1500 comparison matters

The original plan included a fixed-1500 fallback. A separate metadata check made after freezing the plan and before receiving any new grades found a historical distinction. All 39,080 archive entries in the modern rapid clock window have a Classical event tag. This count precedes rating and length filters. The [application](https://github.com/inprealpha/OpenChessCoach/blob/992c0481cd344c590e56a1692b4985f7225dc946/packages/backend/src/game-pitch.ts) prioritizes the named event and does not pass Classical ratings to Maia. A blank profile therefore falls back to 1500 even if game-based level selection is enabled. A profile with known ratings may behave differently.

Run [the tag counter](tags.py) and [the synthetic profile check](pitch.mjs) to verify this distinction. They use no move outcomes and never change the scored sample.

```sh
python3 -B tags.py "$MONTH"
node pitch.mjs "$OCC_REPO"
```

The primary experiment deliberately supplies each side's numerical rating. The full results include descriptive paired intervals for the frozen fallback comparison. These were added after the metadata check. The original ranking and decision criteria stay fixed.
