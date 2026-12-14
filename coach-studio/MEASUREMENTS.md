# How often does a useful comparison exist?

> **Release note.** The illustration transposes the opening before 7.Rxd1. The search routine analyzes the resulting board. The archive figures describe the source games. The selected rows use ordinals within the filtered month and split. These and the board positions may be linkable to their public source.


**The cheap test is productive for narrow chess questions. The richer teaching opportunity was rare.** In 500 archived games a one-move change reversed a concrete rule fact on 3,526 of 31,345 decisions. Finding a pair that also preserves a plausible calculation, materially changes a move’s value and looks natural to Maia proved much harder. No student was tested.

The [machine-readable summary](summary.json) contains the observed counts and timing samples.

## What changed on the board

Each observed decision consists of an opponent’s preceding move and a fixed candidate. In games the candidate was actually played. In puzzles it was the first solver move after the setup. From the common parent, enumerate legal alternatives with the same origin square as the preceding move. Keep the captured role or absence of capture, the resulting check status, the candidate’s legality and captured role, and whether that candidate gives check. Exclude castling, en passant and promotion as either member of the matched two-ply sequence, leaving those decisions in the denominator. Keep all legal moves in continuations.

Sort alternatives by Manhattan distance between destinations, then UCI text. A comparison succeeds if any of three facts reverses.

1. Can the opponent capture the piece just moved on the next ply?
2. Did the candidate give mate?
3. Can the opponent mate immediately after the candidate?

A narrower line test requires that the availability of **any** immediate capture on the moved piece reverses, and that a stationary bishop, rook or queen can capture through the square the changed piece blocks on the other board. A legal capture could still be a bad move. The geometry can also change other plans. The intervention does not isolate a human cause.

| Data | Decisions | At least one eligible alternative | Nearest alone changes a fact | Search changes a fact | Sliding line changes |
|---|---:|---:|---:|---:|---:|
| January 2013 archive, 250 games | 15,489 | 8,573 | 1,028 | 1,805 | 135 |
| January 2025 archive, 250 games | 15,856 | 8,864 | 914 | 1,721 | 123 |
| Game-derived Lichess puzzles | 959 | 449 | 58 | 112 | 12 |

The search found a question in 488 games and a changed sliding line in 195. The nearest alternative alone yielded 1,942 game decisions against 3,526 from the full search. Both methods use ordinary chess code. The comparison measures the extra opportunities available from checking more alternatives. Neither method knows which question the learner needs.

In 124 puzzles the supplied solution used a single forced reply and a mating finish in two moves. In 12, changing the preceding move kept the same sole defense but broke the supplied finish. This says nothing about other winning moves that might remain.

### Cost on a shared machine

One logical CPU, Node 24.22.3, timed per decision across 32,304 game and puzzle cases. The timer covered the comparison routine. It excluded notation parsing, process startup, engine work, model inference, disk access and rendering.

| Pass | Game decisions found | Median | 95th percentile | Maximum |
|---|---:|---:|---:|---:|
| Capture and mate now | 3,396 | 0.014 ms | 0.086 ms | 27.8 ms |
| Also test opponent mate next | 3,526 | 0.050 ms | 0.413 ms | 146.9 ms |

These are observations from individual runs. A practical implementation can use the cheap pass immediately, precompute stronger checks with consent, and omit a comparison if it is unready. The observed Maia-3 run took 26.5 seconds for 384 full-history inferences on this machine after loading, approximately 69 ms per query including history reconstruction. There is no measured end-to-end assistant latency here.

## Challenging the strongest examples

We took the first sliding-line decision in each eligible 2025 game. This gave 96 pairs. For each side of each pair, Stockfish 18 Lite single-threaded WASM evaluated the position before the candidate and the position after it. Clear the hash between searches. Use budgets of 1,024 and 4,096 nodes per position. The two scores have opposite sides to move, so their sum estimates centipawn loss. Give the displayed best move zero loss and clip a negative estimate to zero. Initial scoring maps mate to ±10,000. The stricter count removes every such case.

The exploratory screen asks whether the candidate is within 50 centipawns of best when it cannot be captured immediately, loses at least 150 when exposed, and the engine selects the newly possible slider capture. The stricter agreement check also requires centipawn scores throughout and agreement between each reported best move and the first move of the last unbounded principal variation. This reduces some unstable cases. Search scores remain estimates.

Maia-3 receives the preceding eight positions, including the alternative history where applicable. Both rating inputs are 1500. The illustrative screen requires model probability at least 1% for the alternative preceding move and at least 5% for the fixed candidate on each board. These thresholds and budgets are exploratory. They are neither calibrated to the archived players nor evidence of any person’s thought process.

| Screen | First sample, 96 pairs | Separate sample, 90 pairs |
|---|---:|---:|
| Meets engine screen at 1,024 nodes | 12 | 10 |
| Meets engine screen at 4,096 nodes | 17 | 12 |
| Passes both budgets | 11 | 7 |
| Also passes stricter agreement | 8 | 5 |
| Also passes all Maia thresholds | 1 | 0 |

The two samples have different selection rules. The second uses 900 previously unused games, the next 450 in each archive. It tests an additional idea discovered in the first sample. Require a tactical reply by the originally moved piece that leads to an identical FEN on both boards, including clocks. Tactical here means check, capture or promotion. The two routes may have different repetition histories. The program confirms a possible common forecast. A learner would have to supply the forecast themselves.

Among 55,316 new decisions, 6,465 changed a rule fact. Of those, 1,793 offered tactical convergence. Only 90 also changed a sliding capture. These 90 decisions came from 87 games. For this sample, retain the nearest matching alternative per eligible decision. Apply the same engine and model screens. **None passed everything.** All five passing the stricter engine check came from games where the human played the candidate on the uncapturable board. This suggests looking for sound ideas to preserve, then testing the limits of those ideas.

The three illustrative mate comparisons in [the lesson](README.md) were chosen separately after reviewing the reserved games. They show legal contrasts and do not count toward the 90-pair screen. In case 173, the actual Qxf7 ranked twentieth at roughly 0.12% under the hypothetical Maia settings. Direct evidence should remain available even when a population model considers it unusual.

### Independent checks

The [native trace](deeper.jsonl) uses Stockfish 17.1 with one thread, 8 MiB hash and a fresh 500,000-node allowance per nonterminal position. Evaluations are for the side to move. The trace includes the main game, both immediate-fork continuations, the alternate knight placement and castling alternatives. After 8.Nd5 this particular search selected …Bd7, with other searches preferring …O-O. The teaching claim rests on the legal replies. It requires no unique best defense on move eight.

A separate Stockfish run checked 1,034 full legal move sets and checker lists on 1,021 distinct FENs against chessops, including the matched boards in the two engine samples. The game and the composed exercise also replayed from the standard initial position in both implementations. The Maia wrapper reproduced the ordered top three on all 408 positions in the supplied OpenChessCoach Maia-3 reference fixture.

### A composed stress case

The position `8/8/3Q4/5ppp/r5kp/3BP3/5PP1/4n1K1 b - - 0 34` has a cooperative 67-ply reachability proof in [plans.mjs](plans.mjs). It is a constructed example. Suppose a learner expects Be2, …Nf3, Bxf3 mate.

- In the chosen branch, 34…Ra1 35.Be2+ forces 35…Nf3#. Moving the knight opens the rook line while the knight also checks.
- The nearest rook alternative, …Ra2, allows the imagined sequence but also permits …Rxe2. One favorable continuation would lead the coach astray.
- Of 18 legal moves at the parent, nine matched alternatives preserve the sole defense and the learner’s mate. The nearest qualifying move is …Ra3. Here 35.Be2+ Nf3+ 36.Bxf3# works.
- Back on the first board, the learner can use the same idea. After …Ra1 the only route to mate within two is 35.Qd4+ f4 36.Qd7#. Vacating f5 opens the winning diagonal.

## How much can a teacher infer?

The minimum useful record separates the original position, a learner’s report, the coach’s provisional interpretation, a later correction and the help already shown. In [context.mjs](context.mjs) one synthetic history becomes a 114-byte task-specific input with its active source ID. The 571-byte raw version includes a stale quoted diagnosis. The code uses hand-labeled claims. This comparison demonstrates what was exposed and omitted. It cannot establish that a language model using either representation would perform better.

[teaching.mjs](teaching.mjs) calculates exact outcome probabilities under an idealized two-method comparison. Each matched pair has two distinct lessons with a delayed, unaided binary outcome each. Suppose the true success probabilities are 70% with method A and 50% with B, with independent observations, no carryover and no missing outcomes. Across 12 matched pairs, B still leads in 10.9% of repetitions and 9.9% tie. A correctly clears a two-sided exact paired sign test at 0.05 only 6.3% of the time. This is a sensitivity calculation for this design. It supplies no estimate of either method’s effect on a real student.

The same script includes an eight-pair example with two missing answers. The observed discordant pairs favor A by two to one. Allowing either result for the missing outcomes leaves the difference between −12.5 and +12.5 percentage points. Record a skip as missing. Consider whether a method itself increases skipping.

## Reproduce the work

Use Node 22 or newer. The commands below run from this directory. The release omits both complete game collections. Before any corpus-dependent commands, reconstruct both files [from the source archives](#sources-and-limits) in a private working copy. The [puzzle subset](puzzles.json) is sufficient for the separate [capture audit](../field-checks/README.md).

```sh
npm install --omit=optional
npm run demo
npm test
node context.mjs --show
node teaching.mjs
node study.mjs --fast
node study.mjs
node report.mjs
node report.mjs --reserve
```

For a local installation with these same package versions, set `COACH_DEPS` to the absolute path of its `node_modules` directory. You can then run the Node commands directly. The comparison routine uses chessops 0.15.1, and the independent check uses stockfish 18.0.8. The optional Maia replay needs onnxruntime-web 1.30.0.

Regenerate the pair lists and engine runs in a separate working directory. The supplied JSON files are reference outputs. The full study prints summary lines before the selected list.

```sh
node study.mjs --lines | tail -n 1 > next-lines.json
node reserve.mjs > next-transfer.json
node audit.mjs next-lines.json > next-audit.json
node audit.mjs next-transfer.json > next-transfer-audit.json
NATIVE_FISH=/path/to/stockfish-17.1 node deeper.mjs 500000 > next-deeper.jsonl
```

For the optional model pass, install the optional dependency with `npm install`. Supply the [OpenChessCoach ONNX conversion](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx) of [Maia-3 5M](https://huggingface.co/UofTCSSLab/Maia3-5M). SHA-256 must equal `10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9`. The model is not distributed here. These commands use the included pair lists and engine results.

```sh
node maia.mjs /path/to/model.onnx > next-maia.json
node maia.mjs /path/to/model.onnx --reserve > next-transfer-maia.json
node maia.mjs /path/to/model.onnx --fresh > next-fresh-maia.json
```

To check parity as well, pass the OpenChessCoach `packages/backend/test/fixtures/maia3-parity.json` path as the second argument in place of a flag. The engine and model traces can vary with build, architecture and runtime.

### Sources and limits

Game moves and puzzle facts derive from the [Lichess open database](https://database.lichess.org/) under CC0 1.0. The game input uses bytes 0 through 262143 of the January 2013 and January 2025 rated standard Zstandard archives. The first 700 complete eligible records from each were split 250 and 450 in archive order. We retained SAN move sequences, with no player handles, game links or personal ratings. The selected puzzle input uses the 959 unique Lichess IDs in the OpenChessCoach `data/puzzles.json` and `data/theme-puzzles.json` snapshot. Only the ID, FEN and move array were retained.

The prefixes and curated puzzle collection are convenience samples. Correlated moves, repeated positions and differences in eras or player pools make population extrapolation unsafe. There is no sampling by learner, no live tracking and no estimate of how often a specific student needs these questions.

To rebuild the two corpora in a copy of this directory, install Python 3.11+ and zstandard 0.25.0, then run `python3 prepare.py /path/to/OpenChessCoach/data`. A second directory argument with `2013-01.zst` and `2025-01.zst` containing the exact prefixes avoids downloads. The script prints source and corpus hashes. A local reconstruction with the same prefixes and [puzzle snapshot](https://github.com/inprealpha/OpenChessCoach/tree/a601abe7940de0ae6a778600de1b74101e0ec114/data) matched both original files. It also passed the 1,034 independent move-set and checker comparisons. Verify these SHA-256 values before interpreting the results.

- `corpus.json` `42c50dd350b8f7f5fecddffbd7efac9ae5bbae2bb1ffdd7db038b87a8e509f85`
- `reserve.json` `1b959c05f1c91fa84ca99f1ea01a6bceeb7988c09c09f1bf67363bce34e84b09`

- January 2013 prefix SHA-256 `223d8b6bb8480cd640d3341a0db351f95ce228693f85f5350822e9d775f5f0ac`
- January 2025 prefix SHA-256 `967e517570fb419a9304f7206166f1ca8cc7edde17a25e28644c3c317c472d38`
- Native Stockfish binary SHA-256 `38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6`
