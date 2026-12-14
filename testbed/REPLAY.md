# Replaying the study

## Two examples without installing anything

Run the following command from this folder with Python 3.11 or later.

```sh
python3 replay/demo.py
```

It reads [six ordinary opening positions](evidence/examples.json), recomputes the player's move forecasts and the conservative move screen, then prints how another answer changes the ranking. The stored probabilities and engine scores let this demonstration run offline. The script never opens an app or account.

[Questions.pgn](Questions.pgn) ends each line before the learner moves. Play the boards in sequence without opening the [worked lines](Worked-lines.pgn) first. The choices in these examples are hypothetical, and several answers can be sound.

## Inputs for an independent rebuild

Run `python3 -B replay/check.py` to verify the published totals, local links and example arithmetic without external packages.

The study used Python 3.12.14, one low-priority CPU, one engine thread and one ONNX Runtime execution thread. Install the versions in [requirements.txt](replay/requirements.txt) in a fresh environment. Python exposes the chess library under the name `chess`.

| Input | Public source | SHA-256 of the file used |
|---|---|---|
| January standard rated games | [Lichess, January 2013](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst) | `aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635` |
| February standard rated games | [Lichess, February 2013](https://database.lichess.org/standard/lichess_db_standard_rated_2013-02.pgn.zst) | `c136acdf343293c45252906fee91e3b561fb26a936979f52dbe04bb649a2fd86` |
| Maia-3 5M model | [ONNX export](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx) | `10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9` |
| Stockfish 17.1 | [Official release](https://github.com/official-stockfish/Stockfish/releases/tag/sf_17.1) | `38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6` |

The launcher verifies the two archives and model. Engine binaries vary across operating systems and CPU builds. The launcher records the local engine digest. The 17.1 engine used here reported networks `nn-1c0000000000.nnue` and `nn-37f18f62d772.nnue`. Other builds and search implementations can change the evaluation screen. Timing varies with machine load.

### Rebuild the prediction study

The paths below assume the two public archives and model have been saved under the short names shown. Choose a fresh working directory for the cache.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r replay/requirements.txt
python3 replay/run.py --jan jan.pgn.zst --feb feb.pgn.zst \
  --maia maia.onnx --cache replay-core
```

### Include the engine and outcome audits

Use a separate empty directory for a full rebuild.

```sh
python3 replay/run.py --jan jan.pgn.zst --feb feb.pgn.zst \
  --maia maia.onnx --stockfish ./stockfish --cache replay-full
```

The full run evaluates thousands of opening positions and can take considerably longer than the core run. The launcher passes local files to each stage. Running individual analysis modules outside the launcher without the February file configured can fetch the public February archive. Both months are streamed or processed in memory. Account names are used temporarily to group games and identify overlap between months. The public evidence contains aggregates and anonymous opening illustrations. The local cache also contains board-level results, so only share the aggregate JSON files.

### Reading the output

* [settings.json](evidence/settings.json) records the January development choices. [primary.json](evidence/primary.json) compares forecasts. [generation.json](evidence/generation.json) checks archival support and answer swaps. [rating.json](evidence/rating.json) repeats the main comparison with both actual ratings.
* [economy.json](evidence/economy.json) explores when to ask in January. [january_rule.json](evidence/january_rule.json) reruns the later rule on that month. [replication.json](evidence/replication.json) is the February holdout, including the frozen 50% rule. [reach.json](evidence/reach.json) counts later opportunities without requiring an eventual match at selection time.
* [guard.json](evidence/guard.json) checks the January engine screen. [secondary.json](evidence/secondary.json) compares simpler rankings, a stricter question filter and what happened on the next turn. [sameboard.json](evidence/sameboard.json) compares another answer on the same board with a different reply. [outcomes.json](evidence/outcomes.json) compares historical game results. [response.json](evidence/response.json) checks whether the other side took the opportunity. [timing.json](evidence/timing.json) records local costs. The [move-order check](TRANSPOSE.md) has a separate two-package replay.
* Triple forecast arrays hold log loss in bits, top-choice agreement as a fraction, and multiclass Brier score, in that order. A confidence triple holds the estimated difference, then the 2.5th and 97.5th percentiles. Negative loss differences favor the first method. Positive agreement differences favor the first method.
* The February `independent` group excludes the January analysis accounts. The `new` group excludes any account observed in January. The `all` group also admits returning accounts. These groups overlap. In code and the frozen plan, labels such as `people`, `players` and `person` refer to distinct archived accounts.

## Sources and license

[Lichess](https://database.lichess.org/) publishes its standard rated game archives under CC0. The model comes from [CSSLab's Maia-3](https://github.com/CSSLab/maia3), with encoding documented in the [dataset source](https://github.com/CSSLab/maia3/blob/main/maia3/dataset.py) and the linked OpenChessCoach export. Its weights are distributed separately under AGPL-3.0. [Stockfish](https://stockfishchess.org/) and [python-chess](https://python-chess.readthedocs.io/) are GPL software. Neither engine, archive nor weights are redistributed here. The replay code is offered under AGPL-3.0-or-later. See [COPYING](COPYING).
