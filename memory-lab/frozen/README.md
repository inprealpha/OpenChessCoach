# Reproduce the Maia-3 study

Read [the protocol](PROTOCOL.md) before interpreting the results. The code expects Python 3.11 or 3.12, a recent Node supporting TypeScript modules, a clean checkout of [OpenChessCoach](https://github.com/inprealpha/OpenChessCoach) at commit `992c0481cd344c590e56a1692b4985f7225dc946` with `npm ci`, its [Maia-3 5M model](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx), and native [Stockfish 17.1](https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_17-1_amd64.deb). The study uses the executable inside the Debian archive, not the packaged browser evaluator. The selected code, lock file, model and native executable are hash-checked. Binaries and third-party code are excluded from this bundle.

Set `OCC_REPO`, `OCC_MAIA` and `OCC_ENGINE` to their paths. A single `OCC_HOME` can be used instead if its children are `public`, `maia.onnx` and `occ-native/usr/games/stockfish`. Use separate private output folders for smoke and aggregate collection.

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
bash run.sh smoke smoke-out 1
bash run.sh full trial-out 3
```

The first command inside the launcher verifies all code hashes. The smoke path uses fictional play and compares the original TypeScript inference with Python ONNX Runtime on synthetic positions. A fresh run also requires a passing parity test before model scoring. A full run fetches public CC0 archive prefixes into memory, creates the cohort, computes forecasts and writes an aggregate before running the exercise stage. It then rewrites the aggregate with both sets of results. Completed private checkpoints are reused on a retry. A failed input stage can be restarted in the same private folder.

For separate stages run `bash run.sh prepare trial-out`, `bash run.sh forecast trial-out 3` and `bash run.sh exercises trial-out 3` in that order. Use `bash run.sh report trial-out` to regenerate an aggregate. If network access is limited, `python3 sample.py --fetch-only --out local-archives` saves the public frames for a later run with `MEMORY_ARCHIVES=local-archives`. This optional folder contains original public records including names. Treat it as private.

**Release only `aggregate.json.gz`.** The `private` folder contains behavioral data and move sequences. Changing archive data, runtime versions or model artifacts can invalidate the checkpoints. Compare the source frame manifest in the aggregate for exact replication. The reported model probabilities, player comparisons and neutral exercise labels do not require sending game data to a third-party inference endpoint.
