# When a legal capture teaches the wrong lesson

> **Replay check.** The Paper and Table checkpoints linked below reproduced both saved result files byte for byte with Node 24.22.3 and the pinned Stockfish build. The observations concern those versions.


A rook can take a pawn on h5 with check and still lose the rook. In a bundled game, the earlier Paper caption highlighted that capture. A separate search from the position where White would actually play it graded it a **Blunder**. The current Paper caption requires the saved line to show the reply and the capture before making this suggestion. The three misleading capture notes below now stay silent.

These are local checks of the [Paper scoresheet](https://github.com/inprealpha/OpenChessCoach/tree/a392d15fd3412aa7cefc30e64a83b285a627da2a/packages/web/src/score) and [Table move comparison](https://github.com/inprealpha/OpenChessCoach/tree/bd51703a2ab81406844de20a698209de212171db/packages/web/src/lib/review-score.ts). The scripts exercise the libraries that supply the text. They neither render a screen nor ask a language model for a lesson.

## Seven positions

[The short test](cases.mjs) includes each starting position and its moves. [The results](cases.json) include the current captions, grades and continuations. A null Paper note means the tested helper supplies no special explanation. The screen can still use its saved Coach note.

| Test | Tempting continuation | What the extra search found |
|---|---|---|
| Rook, fixture F4 | 31.R8e5 h5 32.Rxh5+ | 32…Qxh5. White gets −1.07 for the capture and +4.94 for 32.Qe4. |
| Queen, Opera Game variation | 8.Qxb7 c6 9.Qxc6+ | 9…Nxc6. White gets −4.96 for the capture and +3.69 for 9.Qxa8. |
| Recapture, Fried Liver variation | 10…Nxa1 11.Bxd5+ Qxd5 | 12.Qxd5+. Black gets −3.41 for taking back and −0.11 for 11…Kd7. The original top line already chose the king move. |

Each comparison above uses the **mover’s perspective**, in pawns. The extra search tested the suggested capture at the end of the hypothetical line. These three cases were chosen because they exposed a problem. They do not measure its incidence.

Four additional checks exercise different risks.

- **Mate before material.** After 1.Bg8 Rxg8#, Table previously described an attack on a knight. Both variants now name the mate. In the comparison line 1.axb3 Rg8+, the board admits one legal reply.
- **Count from the board shown.** In 5…Bxd1 6.Bxf7+ Ke7 7.Nd5#, the check leaves White one move to mate. Both projections give White mate in one after 6.Bxf7+. Black has only 6…Ke7.
- **An unfinished exchange.** After 4.dxe5 Bxf3 5.Qxf3, the next saved move is 5…dxe5. Table now names the recapture and avoids implying a lasting extra pawn.
- **Two searches can disagree.** In example E8, the saved line begins 18.Qxc3 Bxc4+ 19.Qxc4 and evaluates the line at +2.29 for White. Searching from *after* 18.Qxc3 gives Black −2.39 for 18…Bxc4+ and +1.97 for 18…Qxc5. Both captions describe the conditional recapture accurately. Paper can also compare the two replies when the relevant check is available. The line shown first is a saved observation. Neither search proves which move is intrinsically strongest.

## A controlled check of reply comparisons

[The probe](probe.mjs) uses eight tactical or historical move sequences, E1–E8, and the eight public Lichess games in the repository’s [CC0 test fixture](https://github.com/inprealpha/OpenChessCoach/blob/a392d15fd3412aa7cefc30e64a83b285a627da2a/packages/shared/test/fixtures/lichess-games.pgn), F1–F8 in file order. The app’s sample game occurs once. Moves can still identify public games. This appendix omits player metadata, account identifiers, game links and timestamps.

The probe graded 622 half-moves in 16 distinct games. It selected key moments separately for each colour, giving 84 total. At every moment it deliberately queried the local Engine tool after both the played move and the top candidate. It then ran Paper’s reply selection and tried the saved third move after the other reply. This measured what those **168 scripted checks** could expose. Actual Coach questions and the proportion of Reviews offering a comparison remain unknown.

| Observation | Count |
|---|---:|
| Pairs with two distinct legal replies | 53 |
| Same continuation available, verified in both directions | 33 |
| Continuation changed or became illegal | 19 |
| No third move in the saved line | 1 |
| Pairs supporting a question about which reply attacks a piece | 13 |

The 13 questions overlap the continuation categories. For each pair the probe graded both replies from the same position. The [raw totals and five exceptions](probe.json) preserve the replying side for every reported score.

| Reply source | Best | Good | Inaccuracy | Mistake | Blunder |
|---|---:|---:|---:|---:|---:|
| Earlier Review line | 8 | 40 | 2 | 1 | 2 |
| Additional Engine check | 45 | 8 | 0 | 0 | 0 |

The checked alternative is selected from a search of the reply position. Grading reuses that analysis when available, so this comparison favours the checked alternative by construction. Five earlier replies fell below Good under the new search. That is a reason to label the sources and compare the lines. It does not establish a general accuracy advantage, a cache defect, or a learning effect.

## Search cost and remaining limits

The probe counted 630 requests that reached Stockfish during initial grading, 167 during the scripted checks and 105 while grading the reply pairs. It gave the latter two stages a shared, initially empty Engine service cache, separate from initial grading. Those totals describe this experiment. A live Review can reuse earlier analyses differently. Reading a saved line, validating legal moves, and comparing continuations in the helpers require no new search. Testing an unsupported continuation’s strength or grading a newly played variation can require one.

**Games that continue past a claimable draw remain a caveat.** The parser accepts 1.Nf3 Nf6 2.Ng1 Ng8 3.Nf3 Nf6 4.Ng1 Ng8 5.f3 e5 6.g4 Qh4#. All 12 half-moves grade, yet the shared rule helper reports repetition at 4…Ng8. In the second setup in [the results](cases.json), the half-move clock starts at 98. Six moves parse, but grading stops after two at the fifty-move threshold. A player may decline to claim a draw in a recorded game. The rule helper can therefore announce a draw early or leave later moves without grades.

## Reproduce locally

Use separate [Paper](https://github.com/inprealpha/OpenChessCoach/tree/a392d15fd3412aa7cefc30e64a83b285a627da2a) and [Table](https://github.com/inprealpha/OpenChessCoach/tree/bd51703a2ab81406844de20a698209de212171db) checkouts with their lockfile dependencies installed. Set PAPER and TABLE to their checkout directories and run these commands from this appendix. The supplied snapshots used Node 24.22.3 and Stockfish 18 Lite WASM from npm stockfish 18.0.8, one thread, deterministic searches at depth 10 with up to five lines. The scripts make no external calls and write their results to standard output.

```sh
node cases.mjs "$PAPER" "$TABLE" > cases.replay.json
diff -u cases.json cases.replay.json
node probe.mjs "$PAPER" > probe.replay.json
diff -u probe.json probe.replay.json
```

The small test shares Paper’s graded inputs between the two variants to isolate the wording and score projections. The longer probe checks Paper’s additional reply feature only. Search depth, engine build, cache setup and move-selection rules can all affect the result. No account, browser, Coach transcript or app database is used.
