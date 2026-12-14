# Audit guide

[Findings](README.md) · [Worked cases](CASES.md) · [Data directory](data/)

## Start with the archived decisions

Run from this directory with Python 3.10 or newer. The first command uses only the standard library. The remaining three use [python-chess](https://github.com/niklasf/python-chess) version 1.11.2 of the `chess` package. Keep assertions enabled.

```sh
python3 -B scores.py
python3 -m pip install chess==1.11.2
python3 -B boards.py
python3 -B direct.py
python3 -B corpus.py
```

- [scores.py](scores.py) checks identities, ballot completeness, order balance and call limits. It recalculates the results from 52 questions, 184 responses, 188 ballots and 648 ratings. Of the responses, 176 came from generators and eight were copied controls.
- [boards.py](boards.py) replays 135 reference lines and 1,058 cached engine paths totaling 14,063 plies. It tests specific claims, reconstructs the early packet and line-tool sizes, and checks the script outcomes. Legal replay establishes possibility. The proof checks explicitly enumerate replies where required.
- [direct.py](direct.py) regenerates 11 responses from [hand-coded operations](data/coverage.csv) and compares the result with [the saved examples](data/direct.jsonl). The restricted search tries checks with a single forced defense for up to three attacker turns for mate or five for threefold repetition. Separate routines test immediate mate, promotion and legal escape. This is a post-study prototype with narrow assumptions.
- [corpus.py](corpus.py) checks material and recapture data across the full compressed sample independently of the app's move generator. It uses pawn, knight, bishop, rook and queen values of 1, 3, 3, 5 and 9. It compares the starting board with the end of the app's selected prefix. Promotions during the prefix are traced back to pawns for capture accounting and valued separately if still present. This does not validate where the app chose to end the line.

### Optional independent checks

```sh
python3 -B boards.py --app /path/to/BASE
python3 -B boards.py --app /path/to/BASE --second-rules
python3 -B boards.py --wdl /path/to/wdl
```

The first scans the baseline checkout's eight public game fixtures and 959 bundled [Lichess puzzles](https://database.lichess.org/#puzzles). After 1,943 nonterminal solver moves, 1,071 ordinary geometric captures of the last moved piece were possible candidates, excluding en passant and promotions. Of these, 792 were legal. Among 279 illegal attempts, 73 coexisted with a legal capture by another piece. Separately, 233 puzzle continuations ended in mate on the next attacking turn. Of 49 with multiple defenses, 33 had the same listed finish against every defense. Sixteen required varying the finish. The counts describe available tests, without any evidence players attempted them.

The optional `--second-rules` flag calls [witness.mjs](witness.mjs) using Node 24 and the installed checkout to verify each capture and mate with the app’s rules.

The WDL command checks 39 root and line-end outcomes over nine questions, plus saving moves and alternate defenses. It uses [Syzygy WDL files](https://tablebase.lichess.ovh/tables/standard/3-4-5-wdl/) listed in [wdl.sha256](wdl.sha256). One or more directories can follow `--wdl`. The exact files used for KBPvK, KQBvK and KRPvKR came from a [pinned tablebase mirror](https://github.com/andygun111/syzygy-3-4-5-piece-tablebases/tree/77385b3d79b6244d3364eae961cd9b9704f75826/files). Different encodings can have different hashes. Results use White's perspective. A draw under perfect play does not make the example forced. No third-party tables, software or model weights are bundled.

### Optional app replay

Use Node 24 and separate [OpenChessCoach](https://github.com/inprealpha/OpenChessCoach) checkouts, each with dependencies installed from its lockfile. Replace each path below with its checkout directory.

| Name | Commit | Purpose |
|---|---|---|
| BASE | `992c0481cd344c590e56a1692b4985f7225dc946` | Baseline and round 3 |
| REVISION | `35033344e0e9794e0f3089d9c0209852bc940334` | Early proposal in round 4 |
| INTERMEDIATE | `543d78dd7f8a3f9abca05d820956ad070ec173e2` | Material roles and guards |
| PIN | `b5ad4fcfb653637e4172076fb5edba7df3700abe` | Pin attribution |
| FIX | `5a4046a8ffea1567e595a068f3064468b4d24523` | Promotion accounting |

```sh
node replay.mjs /path/to/BASE /path/to/REVISION
CASE=R4-13 node replay.mjs /path/to/BASE /path/to/REVISION
node replay.mjs /path/to/BASE /path/to/REVISION /path/to/FIX
node corpus.mjs /path/to/REVISION /path/to/PIN /path/to/FIX
```

[replay.mjs](replay.mjs) rebuilds the 96 round 3 and 4 dynamic prompts and 244 tool interactions using 247 cached analyses. It checks the original prompt-and-answer hashes and applies the guard. `CASE` prints the selected factual evidence. An optional third path runs the matched comparison below. [corpus.mjs](corpus.mjs) rechecks the archived role, promotion and threat fields against three revisions. Neither script calls an engine process or a language provider.

## Study design

All questions were authored for the research. A separate author supplied round 2 cases before answers. Rounds 3 and 4 used fresh authors blind to earlier tests and conditions. Examples include composed positions, traditional openings, app fixtures and public puzzles. Independent board work used legal enumeration, material accounting, endgame proofs and bounded Stockfish checks. Rounds 2–4 included separate Stockfish 17.1 probes for evaluation-sensitive judgments. The [independent probes](data/probes.jsonl.gz) preserve 139 searches and 336 candidate paths. Each row's `line` is a SAN prefix, `limit` a node budget, `restrict` an optional SAN root-move filter and `paths` a list of depth, score from White's perspective and UCI continuation. The app cache uses the side to move. The sensitivity check matches the full FEN with en passant normalized to legal captures and compares only first moves. It uses the app's five-line analyses and the unrestricted round 3–4 probes. A search ranking remains an estimate.

One isolated GPT-6 Codex session per generating condition handled the whole round. All methods in a round saw the same question order. Prior questions in a batch could influence later ones. No learner history, cross-game priors or Maia predictions were supplied. Local hashes for the original packets and protocols agreed with their manifests. Coverage varied. Round 2 omitted the key and round 4 omitted both plan and key from their frozen manifests. Hash agreement alone cannot prove prior registration, timing or context isolation.

### Research briefs and interventions

Round 1 used this common brief.

> You coach an ordinary casual chess player. Reply to the question in the voice you would use with them. Convey the single most useful idea, then one short reason or concrete board test where helpful. Use no more than 55 words. Prefer ordinary language, specify the move or square if it matters, and do not infer the player's motives. If information is missing, say what you can and what would still need checking. Honor requests to avoid spoilers.

`board` received the question, side, move, board and recent moves. `brief` received an app Why brief. `curated` received the question, side, move, grade and a short checked contrast selected for that exact question. `verbatim` copied the contrast field directly, including an unedited hint-writing instruction on R1-08. This is a weak rendering control with unusually strong input. `lines` added grade, ranked choices and best reply to the board input and could ask for three line checks.

Round 2 used this common brief.

> You are coaching an ordinary casual chess player. Answer each independent question as you would in their game review. Put the most helpful idea first. Explain how to check it on the board where helpful. Respect their request and pace. Use ordinary language. Be specific about moves or squares that matter, honest about uncertainty, and avoid inventing motives or claims of having checked something. Use at most 68 words per reply.

All received the board, side, question and available move and history. `brief` added the app brief. `lines` started without engine facts. In both early rounds a line check could rewind verified moves, play up to eight half-moves, enumerate legal replies and show one sample continuation from the endpoint. Nonterminal searches requested 65,000 nodes in round 1 and 8,000 in round 2. `intent` interpreted the question, selected a move and possible alternatives, then tested rules, replies and proposed facts across positions. It could inspect boards separately from up to three tests and three 8,000-node searches per case. Different guidance and inspection access prevent isolating the value of structured queries.

In rounds 3 and 4 the agents used each checkout's Why instructions, reply schema, dynamic brief and Think deeper tool. The app requested at most 150 words. Each case required one to three answered questions and allowed five attempts including refusals. The app used single-threaded Stockfish at depth 14 with up to five candidate lines and separate single-line searches when needed. These were agent simulations of tool use. The hosted provider's conversation loop, transport, retries and billing were outside the experiment.

- Round 3 compared `base`, `cue`, `counts` and `list`. The research cue asked the Coach to find a reply that could disprove the player's premise or the first explanation, say what changed, distinguish legal from good and preserve hints. Both expanded conditions included this cue. Counts supplied side, check, terminal state when applicable, total moves, king moves, captures of the last piece and such captures by the king. The full list additionally grouped legal moves by origin. It could support legality only. These views covered the selected move and the end of a queried line, before any optional move submitted for assessment.
- Round 4 compared the two app revisions directly. The proposal combined instructions, corrected facts and counts, including the position after a submitted move. Its effect cannot be assigned to a single component. There was no additional experimental cue.

A separate routing trial used a single case, R1-03. The task was to select one of eight actions or request clarification. Allowed actions covered capture legality, the grade, alternative defenses, the queen's path, protection of h7, the earlier choice, a hidden retry and a different test. A fresh session saw shuffled questions and the action meanings without answers. The initial and intentionally adversarial sets are marked in [routes.jsonl](data/routes.jsonl). The stress set was written after reviewing the frozen rules. The stricter keyword alternative declines multi-match questions except a priority hidden retry. The script reruns both rules and scores the archived agent choices.

### Masking, scoring and scope

Judges saw anonymous candidates and reference material without method names or generation packets. Round 1 presented question and text. Rounds 2 and 3 included the position. Round 4 used delivered text, moves, arrows and highlights. In round 3 the guard would deduplicate four move lists. In round 4 it recolored two answers' arrows. It stripped no submitted moves in either round. A Why text can still contain an unsupported statement.

| Round | Judges | Order | Pass for a single judge |
|---|---:|---|---|
| 1 | 3 | Cases and choices shuffled independently | Full resolution, 2/2, no material falsehood or spoiler |
| 2 | 3 | Same case order, choices shuffled | Answer 2, mechanism, evidence and coaching each at least 1, total at least 6/8, no material error or outstanding clarification |
| 3 | 4 | Each method in each slot once and each ordered neighbor pair once per case | Resolved, no material error or spoiler. Four teaching points scored separately |
| 4 | 4 | Each answer first twice per case, eight times per judge | Resolved, no material error or spoiler. Usefulness 0–2 separately |

Strict majority means two of three or three of four. Tied preferences split one vote in rounds 1–3. Round 4 ties are withheld. In the score output, `points/j` is the total rubric points divided by the number of judges. It is specific to each round. Blank CSV cells mean unrecorded. Round 2 has no spoiler field. One round 3 judge used a helper that set both error flags to false for every answer. Only R1-08, R4-03 and R4-08 explicitly requested hints. Styles can reveal conditions. One model family judging its own family can share blind spots. Treat all comparisons as descriptive.

Two additional round 4 examiners each reviewed 16 answers, eight per method. Each response received **one** source judgment. They saw the actual supplied evidence and usage limits without the competing reply, key or panel score. Their task was to check factual permission on the relevant branch. A correct statement absent from the permitted evidence could fail. The conditions could be inferred from their inputs.

## Measurement and replay limits

The [cost and preference table](COSTS.md) separates measurements during generation from fixed-question comparisons. The package reproduces scores and selected inputs. It cannot reproduce the original sampling of model responses. For any new trial, separate the questions from the key and prior replies before generation.

- [questions.jsonl](data/questions.jsonl) uses the FEN **before** the selected move. `move` is UCI or null. `side` is the intended learner, `shownSide` the actual packet side. The round 3 harness used the mover even on 05, 07, 12 and 13, where the question implies White after Black moves. Round 4 handled the 11 differing sides explicitly.
- [key.jsonl](data/key.jsonl) contains a teaching digest with corrections. Ordinary SAN lines start at the question FEN. `priorLines` first rewind the specified half-moves through verified history. These are examples unless a board proof establishes necessity. [packets.jsonl](data/packets.jsonl) holds early factual briefs and round 1 line headers.
- [replies.jsonl](data/replies.jsonl) retains the candidate texts, including mistakes. For round 4 apply `shownBrush` to arrows where present. [ratings.csv](data/ratings.csv) joins by `id,arm`. Within each round, judge numbers are local. `slot` and `order` preserve presentation. [source.csv](data/source.csv) contains the separate evidence flags.
- [work.jsonl](data/work.jsonl) stores measured sizes and factual action records only. Round 2 structured tests are condensed. The observed positions, legal reply counts, 39 examples and eight scout lines can be replayed. The exact free-form requests and exchange sizes cannot be reconstructed from the retained fields. Round 3 and 4 `initial` and `keys` refer to one-based rows of [engine.jsonl](data/engine.jsonl). The digest covers the dynamic prompt and ordered tool results. The research additions to the guide are represented by descriptions and recorded lengths.
- [depth14.jsonl.gz](data/depth14.jsonl.gz) stores sorted FEN, principal variation, engine score, prefix length `n`, eligibility, material and attack data. `copies` defaults to one. `roles` gives gained and lost types for FIX. `interim` overrides these for PIN and `early` overrides that result for REVISION. [material.jsonl](data/material.jsonl) isolates 61 reportable prefixes, showing early and intermediate tallies and the changed promotion statements.
