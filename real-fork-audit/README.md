# When repeating a move looks dangerous

**We rejected the tactical warning.** A repeated move could let the opponent take a pawn without an immediate recapture and still be sound. A factual exercise can ask which board allows the capture. Whether players benefit from another exercise remains untested.

## Local results

The [Mitchell J Lichess collection](../selection/rebuild/README.md#pinned-inputs), reused by [several studies](../PROVENANCE.md), contains 20,058 rows. Deduplicating game IDs and applying minimum opening length and identity checks yielded 18,917 games and 15,538 accounts. This is a convenience sample. Accounts on both sides of one game can contribute. These are descriptive results, with no claim about current users.

Each column takes exactly the newest N available games for every account with at least N games. The denominators change. The columns are not a longitudinal comparison.

| Observation | 5 games · 1,064 accounts | 10 games · 660 | 20 games · 382 | 30 games · 241 |
|---|---:|---:|---:|---:|
| Target on both boards, capturable on just one | 198 | 351 | 331 | 230 |
| One new capture with a clear cause, actually played | 32 | 75 | 113 | 108 |
| Also no immediate recapture or a cheaper attacker | 11 | 37 | 66 | 62 |
| Also captured a non-pawn | 1 | 1 | 2 | 1 |

The shared parent must be identical, including turn, castling and legal en passant rights. The opponent’s move must differ, the account must then play the same UCI move with matching notation and captured role, and the two examples must come from distinct games. Exclude the player’s first move. A clear cause means both opponent moves and the repetition are quiet, the new capture is unique, and the actor either just moved or had its line opened. The stronger filter counts only legal immediate recaptures and uses rough material values. An unobserved reply is never treated as declined. This uses the app’s first ten plies, so a reply can only be witnessed after White’s fifth or Black’s fourth turn.

## Is the contrast tactically meaningful?

Using **all available games** per account, with a cap of 150 that no account reached, the stronger witnessed rule produced 154 accounts out of the 3,963 with two or more games. The deterministic selector picked one example per account before engine analysis. [Its ranking rule](detector.py) uses mate, non-pawn targets, checks, direct attacks and repeated support among its tie breakers. These counts have a different denominator from the fixed-window table.

* The 154 selections comprise 57 unique pairs and just 33 unique changed-board, repeated-move and response combinations. 73/154 (47.4%) show 1.d4 d5 2.c4 dxc4, the Queen’s Gambit Accepted. Only three target a non-pawn.
* All 57 pairs pass the app’s legal move cross-check. For 103/154 (66.9%), the repeated move was sound in both positions. For 31/154 it rated Mistake or Blunder on the changed board. For 152/154 the witnessed capture itself was sound.
* Only **26/154 (16.9%)** satisfy all three conditions for the proposed warning. The repeated move was Best or Good on one board, Mistake or Blunder on the other, and the witnessed capture was Best or Good. The other 128 selections failed at least one condition. The legality question has a different target. Other selectors could do better.

The offline check used local Stockfish 17.1, one thread, 16 MB hash, fresh game state for each of 169 distinct positions, 30,000 nodes per position, median depth 13. App grading was reapplied independently using the shared TypeScript implementation. This shallow diagnostic cannot certify a lesson or establish learning outcomes. No engine was used to select examples.

## Does one common opening explain the rejection?

| Weighting | Selections | Sound on both boards | Strict warning |
|---|---:|---:|---:|
| One per qualifying account | 154 | 103 | 26 (16.9%) |
| Exclude the Queen’s Gambit offer | 81 | 30 | 26 (32.1%) |
| Equal weight for each distinct pair | 57 | 23 | 15 (26.3%) |

These last two checks were added after seeing the results. All 73 Queen’s Gambit offers were sound on both boards. Removing those offers raises the fraction of strict warnings from 16.9% to 32.1%. Even in the remaining sample, 55 of 81 choices fail at least one warning condition. Counting each distinct pair once changes the question again. Neither analysis measures future play or lesson quality.

## Two positions to try

Play White's second move on both boards before looking at the engine grades.

| Same White move | First position | Changed position | Selections | Result at all three budgets |
|---|---|---|---:|---|
| 2.c4 | 1.d4 Nf6 2.c4 | 1.d4 d5 2.c4 dxc4 | 47 | Sound on both boards |
| 2.Nf3 | 1.e4 e5 2.Nf3 | 1.e4 d5 2.Nf3 dxe4 | 8 | Met the strict warning rule |

In both examples Black can take a pawn only in the second line. The first pair is the most frequent of the 57 pairs. It supplies 47 of the 73 Queen’s Gambit offers. The second pair gives the detector a genuine positive under its scoring rule. Even here the player may have intended a gambit. These illustrations were chosen after scoring.

## Does a deeper search change the warning?

We reran the same 169 positions from scratch with Stockfish 17.1. The 30,000-node run matched all archived move, score, mate and depth fields. The two larger budgets were added after seeing the original results. They use the same selections and frequencies. Different searches of one position do not supply additional observations.

| Nodes per position | Median depth | Sound on both, out of 154 | Strict, out of 154 | Original 26 still strict | Newly strict | Strict with equal weight per pair |
|---|---:|---:|---:|---:|---:|---:|
| [30,000](eval-30000.jsonl) | 13 | 103 | 26 | 26 | 0 | 15/57 |
| [150,000](eval-150000.jsonl) | 17 | 102 | 28 | 25 | 3 | 17/57 |
| [450,000](eval-450000.jsonl) | 21 | 102 | 25 | 22 | 3 | 14/57 |

The total stayed between 25 and 28. **Only 21 selections qualified at every budget**, while 29 qualified at least once. At 450,000 nodes four original warnings had disappeared and three other selections qualified. The conclusion about the selector survives, but an individual warning can change. This comparison tests search effort within one engine family. It supplies no evidence about a player's reason for choosing the move or how they would respond to a lesson.

The [sensitivity check](sensitivity.py) verifies the two examples, the three score sets, their [150,000-node](mirror-seen_strict-0-150000.json) and [450,000-node](mirror-seen_strict-0-450000.json) summaries and the overlap of qualifying cases. The application's independent grading code matched all three sets of totals.

## Scope and replay

The full detector ran on this one convenience sample. Other archives were examined for feasibility only. The same opening can supply many accounts, and one game can appear in two account histories. The labels describe the first ten plies of eligible games. The full-history comparison uses the available games up to its cap, with no requirement that the pattern still be recent. The clock and repetition history are absent from the position-only engine check. Even the larger budgets give finite estimates. Selection effects, opening concentration and the absence of full game histories remain.

From this chapter, run the following with Python 3.12 and `chess==1.11.2`.

```sh
python3 -B check.py
python3 -B sensitivity.py
```

The [local check](check.py) verifies the fixed-window table against [saved counts](mirror.json), replays [57 opening pairs with frequencies](mirror-options.json), applies [the grading calculation](judge.py) to [169 position scores](eval-30000.jsonl) and compares the [strict result](mirror-seen_strict-0-30000.json) with the [application totals](verified.json). Position keys are hashes of the board state. There are no account-level records. The check assumes the saved selection counts and evaluations. It cannot re-establish which player saw which move.

### Optional reconstruction

To check the [history filter](histories.py), [selector](detector.py) and [coverage counts](audit.py), copy the chapter into a new private work area. Supply the original [CC0 Lichess CSV](../selection/rebuild/README.md#pinned-inputs) from the Mitchell J collection with its original line endings. Keep all source data outside the publication. These commands overwrite generated tables in the working copy.

```sh
export OCC_GAME_CSV=/absolute/path/to/games.csv
python3 -B audit.py mirror
python3 -B check.py
python3 -B sensitivity.py
```

The [application cross-check](verify.mjs) accepts a separate local OpenChessCoach checkout with its dependencies installed. The [browser prototype](question.mjs) is a narrower smoke test on one pair. The full selector is Python. The exact application revision of the historical run is unrecorded. For the independent replay, the [Decision Book checkout](https://github.com/inprealpha/OpenChessCoach/tree/a601abe7940de0ae6a778600de1b74101e0ec114) supplied the following shared source files. The two modules give the grade for each move. The separate thresholds for grading a repair in the [transfer exercise](../transfer/revisions.md) do not apply here.

| File under `packages/shared/src` | SHA-256 |
|---|---|
| `chess.ts` | `72a7a4e84b022f2e732511d6e916c09416996af30b11b4343ac97cff9818e4af` |
| `grader.ts` | `666b1cc7369dd7cbd4f11f34d1df97e08b620df3adcc072fc2c8051b1b1151e0` |

```sh
export OCC_REPO=/absolute/path/to/OpenChessCoach
node verify.mjs
node verify.mjs 150000
node verify.mjs 450000
```

For fresh engine scores, copy only `judge.py`, `detector.py` and `mirror-options.json` into a new private directory. The judge reuses cached scores if they exist. Run these commands there with the [pinned Stockfish 17.1 build](../selection/rebuild/README.md#pinned-inputs). The executable used for the replay had SHA-256 `38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6`.

```sh
export OCC_ENGINE=/absolute/path/to/stockfish
for budget in 30000 150000 450000
do
    python3 -B judge.py mirror "$budget" 0 seen_strict || exit 1
done
```

Compare evaluations by position key. Removing the other selectors can change row order. A new engine build or evaluation network could change the scores.
