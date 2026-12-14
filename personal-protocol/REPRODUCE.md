# How to reproduce the comparison

> **Release note.** The [public bank](../transfer-bank/bank.json) contains 72 shorter setups. Its SHA-256 is `28c4006d3afee305a8f9836949fa8b266dc6c3140fd3ff711c349dcf2f2fa98a`. To retain the original exclusions, [the importer](corpus.mjs) checks the SHA-256 of each piece placement against [the same 3,173 distinct placements](placement-exclusions.json), in sorted digest order. The set includes the old setup paths, captures and legal attacks. It contains no game order or player labels. With the original archive, the public importer reproduced both rule receipts byte for byte, including 10,040 total excluded placements.


## Inputs and scope

Use [OpenChessCoach at `8bed8ef`](https://github.com/inprealpha/OpenChessCoach/commit/8bed8ef4c7fddc24aa8cf1e75e663ed02dbdc7ee) with its locked dependencies installed using `npm ci`. The experiment used Node 24.22.3, chessops 0.15.1 and the npm stockfish 18.0.8 Lite single-thread build. Work in a disposable copy of this chapter. Place the checkout in a sibling directory named `paper` and the [exclusion bank](../transfer-bank/bank.json) and local archive in another sibling directory named `transfer-bank`. The study scripts write their results inside the experiment directory. No signed-in provider or live game data is needed.

The public [Lichess January 2013 archive](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst) is CC0 1.0, credited to Lichess contributors. Its local filename was `2013-01.pgn.zst`. Its SHA-256 is `aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635`. The original full-history exclusion bank had SHA-256 `f93022fa066c82524bae131bab7f83abd0edb0a465fd528fb0885df144084bcb`.

## Selection

1. Stream standard-game move lines, omit annotations and replay from the standard start. Skip headers. Confirm the event with legal play, the attacking colour and the actual square. This matters because the notation Bxf7+ can also occur on Black’s turn. All 8,155,187 mainline plies parsed in the ordinary-play pass.
2. For candidate examples, take checks by White’s bishop capturing on f7 or Black’s bishop capturing on f2. Exclude positions immediately before or after the check and short game continuations overlapping the 72-position comparison set, its recapture and reply boards, 959 public puzzles and their solutions, 189 Lesson parts, or the eight reference games. Compare piece placement alone for these exclusions. This rejects matches even when rights differ. The exclusion list spans 10,040 placements including prefixes.
3. Deduplicate eligible roots by the first four FEN fields. Require a captured pawn, adjacent king, at least five plies so far and a recorded next move. The discovery set held 3,835 boards. Within each group match the bishop's UCI move, the king square and check notation. Prefer few changed squares, comparable material and the deciding reply actually played. The first three questions use two positions whose legal response sets differ by exactly one move. For the rook cases require the same rook capture to have occurred on both boards, then test taking the rook.
4. Select four first pairs and four mirrored later pairs for illustration. Replay each UCI prefix and its two-ply historical horizon. Check the full legal move list against Stockfish `go perft 1`. Independently compare against the archive again. All 16 prefixes plus horizons occurred. Fifteen occurred once, one occurred four times. Selection favored clear positions. No historical player intention is known.

## Feasibility of a nearby alternative

For each discovery board, step back before the opponent’s preceding move. Try each other legal move, then require the same bishop move to be legal and give check with an adjacent king. Require both boards to support the question and change the yes/no answer. The rook version also requires the same rook origin. The stricter comparison fixes the king square and whether the bishop is a checker, changes precisely one legal UCI reply after the bishop check, and excludes captures, castling and promotions from both preceding choices. The final rook boards may differ by more than one legal move.

The search sample took the first 256 eligible positions sorted by the first 16 hex digits of the SHA-256 of their space-separated UCI prefix. Re-evaluate the preceding turn at depth 14 with five lines to approximate what a saved Review could supply. Filter for Best or Good per the app's Move Grade formula. A sound preceding move by itself does not certify the ensuing sacrifice. The counts below measure available comparisons.

| Desired contrast | Applicable in all 3,835 | Any preceding move changes answer | Applicable in sample | Listed alternative | Best or Good alternative | Best or Good and stricter match |
|---|---:|---:|---:|---:|---:|---:|
| Another piece besides the king can take | 1,750 | 1,494 | 127 | 48 | 31 | 10 |
| A reply besides king takes exists | 1,750 | 314 | 127 | 6 | 6 | 5 |
| The king can stay in place | 3,835 | 3,351 | 256 | 116 | 72 | 25 |
| Immediate recapture after a rook takes | 806 | 196 | 59 | 6 | 5 | 2 |

The two 1,750 denominators require that king takes be legal. The ordinary counts in the report pool both colours. They use non-mating checks delivered by the moved piece and count a game once per condition. Different conditions can occur in the same game. The repeated king-only contrast requires one position where the king is forced to capture and another where it is the only possible capturer but may decline.

## Commands

Run these commands in sequence in the working copy. They regenerate the local working files and replace the recorded results in that copy. The first two commands read the full January archive. Keep the generated `roots.ndjson` and intermediate candidate lists local.

```sh
node ordinary.mjs
node mine.mjs
node branches.mjs
node branch-sf.mjs 14 256
node pairs.mjs
python3 deck.json.py
node verify-rules.mjs
node verify-rules.mjs later.json later-receipt.json
node cases.mjs
node cases.mjs 173a0d05a828d818 b0cbd68b15273760 00d0e2a0280415d2 cc16306d38f74364 31920456a9aeda1f 2fa534fd899f6c10 3b8e26448ac5d712 2ef2b8179ddaa528
node deeper.ts
node legal-routing.mjs
```

`cases.json` and `cases-additional.json` give both depths for the selected comparisons. `rules-receipt.json` and `later-receipt.json` give full move sets checked independently. The source prefixes in `examples.json` and `later.json` use UCI and ordinary castling notation. A historical horizon may include a poor move. For example, the legal escape Kd7 was a Blunder.

## Language test

The 18 authored cases and route table are in [the worksheet](blind/worksheet.md). The separate [key](grading/key.json), [rubric](grading/rubric.md) and hashes were fixed before opening responses. Each of two fresh contexts of the same model received one combined worksheet. No case was retried or repaired. A correct answer requires the exact route and exact SAN path, or explicit null on a control. The second context repeats the same test and cannot be counted as 18 additional examples.

The lexical fallback was written after the examples and answer key, before examining either output. It looks for first-person language, then a rook plus capture words, then a king plus exclusivity, compulsion or motion words, in that order. It has no negation or correction logic. Its errors were 02, 07, 10 and 14. This is a transparent comparison with one simple implementation, and further rule tuning could change the result. An explicit four-choice menu avoids the need for linguistic classification altogether.

```sh
sha256sum -c freeze.sha256
sha256sum -c baseline.sha256
sha256sum -c responses.sha256
node grading/self-test.mjs
node grading/lexical.mjs
node grading/score.mjs grading/lexical.json
node grading/score.mjs grading/response-a.json
node grading/score.mjs grading/response-b.json
```

The response checksum list uses the filenames in this package. Its original digests and both response files are unchanged. The scored outputs are stored separately from the worksheet. To repeat a blind run, share only that worksheet and preserve the first returned JSON unchanged. The provider schemas, latency, practical value, personal preference and transfer to later chess decisions require their own trials.
