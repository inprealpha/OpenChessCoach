# Reproduction guide

Run the commands from this directory. The analysis was tested on CPython 3.12. It uses no credentials, services, new engine searches or generated explanations.

## Reproduce the numerical analysis

The following commands use only the Python standard library.

```sh
python evidence.py
python precision.py
```

`evidence.py` rebuilds every cell in `replay.json` and `narrow.json` from `evidence.json.gz` and checks equality. The compressed data contain category flags, ordered decisions, thresholded losses, ordinal games and relative whole-day lags. Names, external game IDs, exact time, ratings and move strings are omitted. The cache supports these frozen thresholds only. It cannot independently verify a chess label or recover a player's history.

`precision.py` enumerates the probability of a correct selection under fixed ability and the probability of rejection in a matched-pair experiment. It includes worst-case binary completions for missing outcomes. There are no sampled learners in those calculations. The analysis assumes a fixed horizon. Repeated testing until a favorable result would require another procedure.

## Demonstrate the scoring rule

These commands also require the Python package `chess==1.11.2`.

```sh
python probe.py
python tests.py -v
```

`probe.py` uses scripted moves. It demonstrates reserving one pair, checking novelty, preserving first responses, masking feedback until the end, and keeping missing or contaminated data separate. Test items are visible to the reader of this report and must be retired for anyone who has seen the answers. The reference code trusts external source and lineage identifiers. Mirrored positions here use python-chess's vertical reflection with colors reversed. Other transforms must share a lineage identifier. The script is a local simulation, without a persistent clock, authenticated event log or interface.

## Rebuild the chess labels if the original data are available

The original grading and forecast records are not included. They were derived from the [same 576 public games](../selection/METHODS.md#sampling) used in other chapters. This section documents an archival process. The rebuild in the selection chapter omits the game key and split fields required by `extract.py`. Its similarly named outputs require the header restoration described below. The standard-library replay and scripted examples above work with this package alone once the indicated dependencies are installed.

### Restore the original headers

First complete the [selection rebuild](../selection/rebuild/README.md) through `reviews.mjs` for the full repeat cohort. With Python 3.12 and `chess==1.11.2`, the following command checks both hashes in memory. It uses the public CSV to recover the source key and time control, and assigns development or test status by the original account index. It verifies the moves against the selected games. Different engine, model or serialization results can prevent an exact match.

```sh
python3 -B rebuild_inputs.py /path/to/games.csv /path/to/selection-work
```

For a full local rerun, work in a **disposable copy** of this package. The analysis below rewrites local caches. The sibling `laboratory` directory must be absent. Add `--write ../laboratory` to the command above. It creates the directory only after both digests match. Its contents include source game IDs and full move histories. Keep them local and out of any shared report.

The original files were identified by these hashes.

| File | SHA-256 |
|---|---|
| `../laboratory/grades.jsonl` | `3267d573a22f2fa0ae301d9fb6db79c0725010862969f7b57605714f4e9e40a4` |
| `../laboratory/prior.jsonl` | `6ff1eef31815dacbbe565f606aa0d501cf2ed8e45ec92cbff9bb773dc020dd5c` |

```sh
python3 -B extract.py
python3 -B replay.py
python3 -B narrow.py > narrow.json
python3 -B evidence.py --build
python3 -B bank.py
```

The files contain 576 distinct games, ordered within 48 players. Games are numbered 1–12 here. The first 16 players in the supplied development split inform population estimates. The held-out split contains 32 players. `extract.py` reconstructs moves from the starting position with legal chess rules. On each person's own turn from ply nine onward, it requires at least two choices. It discards repeated states for future scoring, using placement, turn, castling rights and legal en passant. The identical future window for all policies excludes any state seen in games 1–5 even when the policy lacks that history. The one-game policy sees only game 5 and deduplicates within that game. This is a history masking experiment, not a true sample of new players.

A recapture means a legal capture on the preceding capture's destination. A piece capture takes a knight, bishop, rook or queen. A check includes mate. For each action both doing and declining it must be legal. A positive opportunity requires that all supplied candidate moves within 40 centipawns of the best take the action. A negative opportunity requires that they all decline. For a mate score only an identical signed mate distance counts as near-best. A miss crosses that boundary and has supplied `winLoss` at least 0.10. A different costly error within the same action class is outside this outcome. Unlisted alternatives and search noise can change these proxy labels. The exact one-reply rule instead checks legal moves and every necessary opponent reply. It counts automatic draws as avoiding mate. Recorded punishment requires the opponent's next move to be checkmate.

The default maximizes the development fraction with a later miss in games 6–10. The regularized ranking adds two times the development missed-game rate for games 1–5 to the player's number of distinct games with a miss, then divides by observed games plus two. Ties follow the default order. Policies fall back to the population default if there is no past qualifying miss. `replay.py` reports a paired percentile interval from 20,000 resamples of 32 players with seed 1881, conditional on the development estimates and archive. The sign test compares discordant binary outcomes. Note the sample is small and selected for usable histories.

`narrow.py` narrows exact opportunities after seeing the broad counts. It requires both outcomes among the supplied top three human-model moves, or all moves if fewer. A further exploratory filter requires the supplied top engine score to be within ±300 centipawns. The missing rankings coincided with extreme values of the archive's `before` field in this subset. We did not infer behavior from unlisted probability mass. The ranks may lack calibration and a plausible candidate is no evidence of what a specific person considered.

`bank.py` enumerates legal example candidates in development games only. The zero-indexed source positions 27, 83 and 266 under this data hash were selected to demonstrate legal scoring. This is an illustrative convenience sample. The last two have predicted first moves Nxf3 and Rxd8. The first uses a distinct game with a player who actually chose g6. The scripted later responses belong to no real participant.

## Analysis chronology

`PREREG.md` records the initial authored plan. `SPEC.md` fixes the data-specific policies after schema inspection. `EXPLORATORY.md` records the subsequent plausible-choice sensitivity. These are contemporaneous design notes, without independent timestamps. The ±300 centipawn threshold and severity breakdown are additional exploratory checks. There are no treatment results.
