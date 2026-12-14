# Reproduce the opening study

The artifact contains original analysis scripts and aggregate data. No raw PGNs, player handles, numeric player keys, game identifiers, weights or engine binaries are distributed. The supplied deck and probes use legal board states and original wording. The reports contain no player-specific records.

## Check the delivered positions

With Python 3 and the `chess` package available, run `python3 repro/audit.py --verify-dir .` from the report directory. This reads the published deck and proofs. It reconstructs every FEN, replays the stored principal variations, recomputes winning-chance losses from the supplied scores and checks the geometric cues. This fast check trusts the supplied engine scores. Run `python3 repro/review.py --verify-dir .` for the explicit successor checks, the Italian material sequence and the two-million-node sensitivity. The full reproduction reruns Stockfish.

For independent engine checks without the archives or the application, set `OCC_SF` to a Stockfish 17.1 executable. Run `python3 repro/replay.py --card italian-f6 --budget 160000` from this directory. Omit `--card` to check the full published set. Omit `--budget` to check the original two node budgets and depth 22. Use `--plan` to list the number of distinct searches without running the engine. The replay always starts from the public FEN on one thread, with no study cache. The [independent 160,000-node rerun](replay-160k.json) reproduced all 136 checked scores and recorded move prefixes exactly. Use `--budget 2000000` for the additional sensitivity searches. It compares the score and the recorded principal-variation prefix. A different engine build or network can change either.

## Inputs for the full study

Use the public [Lichess database](https://database.lichess.org/) under CC0. The sample excludes games with unusable headers or an incomplete opening move pair. Game results have no role in the analysis. Each archive is read through a streaming decompressor. Only seven full moves are retained, with integer indices local to a single month. The same person can appear in different months. All dates refer to UTC game start times.

| Shell variable | Local input | SHA-256 |
|---|---|---|
| JAN | [January 2013](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst) | aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635 |
| MAR | [March 2013](https://database.lichess.org/standard/lichess_db_standard_rated_2013-03.pgn.zst) | 89da64fc3c1fe3bfd571d7f626232189f3259aa728b46ea81e5cb8f3fdb34b9e |
| MAY | [May 2013](https://database.lichess.org/standard/lichess_db_standard_rated_2013-05.pgn.zst) | f044607c9f565831524dbedfd474100c8604dba008600bfaf1b7a48ced74c17b |
| OCC_SF | Stockfish 17.1 CPU executable | 38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6 |
| OCC_MAIA | Official Maia-3 5M ONNX model used by OpenChessCoach | 10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9 |

Set `OCC_REPO` to a local OpenChessCoach source checkout with installed dependencies and the Maia-3 adapter at `packages/backend/src/tempting-moves/maia.ts`. The reproduction bridge invokes those deployed board and model APIs. Its probabilities agreed with the adapter used in the study across 115 sampled requests to the precision retained by this study. The raw adapter used one CPU thread. Results can change with another engine, model, search configuration or chess library.

The run used Linux, Python 3.12.14, Node.js 24.22.3 and the packages in `repro/REQUIREMENTS.txt`. Use absolute paths for the six exported variables. From this directory, run `bash repro/run.sh /absolute/path/to/empty-scratch`. It runs serially, binds to one permitted CPU and uses low scheduling priority. Set `CPU` to choose a different permitted CPU. No credentials, remote model, payment or network service are needed. The run can take considerable time. It writes its aggregate outputs to `release/` inside the scratch directory. Keep the intermediate caches local.

## What the stages do

1. Read the CC0 archives and build the January candidate list. Stockfish screens the familiar and contrasting branches. The catalogue and population rates are fixed before later games are scored.
2. Choose a single item from the player’s earlier moves and count actual encounters later. Additional tests separate the opportunity, the learner’s move and the opponent’s reply. The alternative human forecast uses the official Maia-3 model.
3. Evaluate the previously played response independently of how likely a human was to play it. Fit the comparison models on later January decisions and score them on later March and May decisions. Separate checks use different costs, a larger search and a restricted set of new opponents.
4. Test every reciprocal match in the screened catalogue. Verify the hand-selected subset separately at depth 22, then freeze the compact deck. The May check uses the eligible subset without tuning its membership on May outcomes. The optional probes receive separate evidence.
5. Run the geometric audit on the released deck. The CSV of reciprocal pairs also includes failed screening cases. Its two numerical columns per direction are the raw favorable and unfavorable score gaps at 850,000 nodes. A negative gap can occur because root and child searches were independent.

The dated analysis plan in `repro/protocol.md` identifies what was fixed before each holdout. It is a local record of choices, without a public registration. Additional robustness and generalization analyses were exploratory.


## Additional output files

- `performance.json` contains the primary selector checks at different history lengths. `readiness.json` contains the first-encounter viability analysis. `memory.json` separates literal repetitions and related positions. `copying.json` tests a single repetition weight. `history-depth.json` and `repeated.json` test evidence from multiple visits. `robust.json` compares longer searches and a winning-chance threshold. `forward.json` repeats the main analysis in May.
- `residual.json` tests extra historical and human-policy controls, then swaps the last-response quality signal for an average over comparable players. `sensitivity.json` checks opponents, opening concentration and turn.
- `transfer.json` tests new boards with similar geometry. `pressure-memory.json` checks whether a different weak move allows the original counter. `receipt.json` records whether the opponent actually chose the earlier counter.
- `next-game.json` compares one selection per colour with one selection per person, with and without advance colour knowledge. `next-adjacent.json` removes the one-day gap.
- `answers.json` compares the small answer list with actual later choices. `tradeoff.json` compares practical tiebreakers on the same 436 eligible May histories. `common.json` includes the successful and failed attempts to find a shared third move.
- `witnesses.json` contains explicit successor probes at both node budgets and depth 22, including each position in the Italian pawn-offer example. `stress.json` records the longer searches. `review.json` contains the supplemental audit. The source, deck and optional probes share no player identifiers.
