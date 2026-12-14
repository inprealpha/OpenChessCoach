# Run and audit the study

## Offline exercise

Python 3.12 and `chess==1.11.2` were used. The exercise is a terminal prototype with two authored routes. Input is chess notation, not arbitrary prose. The English role-plays in [exchanges.md](exchanges.md) were conducted separately.

```sh
python -m pip install -r requirements.txt
python coach.py black
python coach.py white
python -m unittest -v test_study
```

Use one answer per prompt. These inputs replay the two fictional examples. Use `?` to skip, `quit` to stop, or answer no to reject the suggested reading of the move.

| Case | Original calculation | Confirm | Answer after cue | Changed board |
|---|---|---|---|---|
| Black | `Bxf7+ Ke7 Nd5 Kd7` | `y` | `d5 e5 e5` | `Kd7` |
| White | `Nxe5 Qxg4` | `y` | `Nxg4` | `no` |

Use `dxe5 Qxg4` or `Nxe5 Qxg4 Nxg4` as White to see why the coach **declines** the proposed note. You can enter multiple branches separated by a vertical bar. If you enter no line, the study can still run as practice.

### Returning to a study

```sh
python coach.py black --note one-study.json
python coach.py review --note one-study.json
python coach.py show --note one-study.json
python coach.py forget --note one-study.json
```

The default run is in memory. An explicit path and confirmation create a local plaintext file with owner-only permissions on Unix. The file records a fixed case identifier, day, prompted result, coached result and optionally one later pair of responses. The identifier resolves to the approved recollection in the demo. It stores no transcript or user identifier. The file remains until deleted. Putting it in a synced directory can make a copy elsewhere.

Review randomizes the order of the two boards and withholds feedback until both answers are in. The first is the less contaminated observation. The second tests sensitivity to the changed detail. A previously successful prompt is adapted after a miss. Otherwise the coach shows a concrete proof. The note distinguishes same-day from later-day practice. A saved pair cannot earn repeated credit. Declining to save leaves no record of exposure. A later-day exercise is still a prompted study, not an unaided in-game decision.

## Reproduce the chess checks

```sh
python repair.py --pgn study.pgn --engine /path/to/stockfish --nodes 180000 > proof.json
```

Without `--engine`, the rule proofs and PGN still work. The six paired studies cover the queen trap, an equal-material control, two recapturers, a pinned defender, a back-rank check and a protected queen check. PGNs include answers and are suitable for inspection. [proof.json](proof.json) records legal replies, interventions and Stockfish lines. The engine reports scores from White’s perspective there.

The generator enumerates permitted one-ply replacements in a legal history. It replays the suffix exactly when possible. Where a changed origin is allowed, an unambiguous piece type, target, capture status and promotion must match. Fixed-origin facts should stay locked. The pin comparison requires preserving Qxg4 while changing e2g4 to d1g4. Literal coordinates alone missed the only match. All modifications are study variations, never changes to the recorded game.

## Public corpus

[2018](https://www.pgnmentor.com/events/Candidates2018.pgn) · [2022](https://www.pgnmentor.com/events/Candidates2022.pgn) · [2024](https://www.pgnmentor.com/events/Candidates2024.pgn)

Use the files as distributed by PGN Mentor. The analysis includes 56, 55 and 55 parsed games respectively. No claim is made that each file contains a complete tournament. The JSON reports include input SHA-256 hashes. The corpus contains elite tournament play. It gives no evidence of any player’s intended reply, thought process or likelihood of benefiting.

```sh
python corpus.py Candidates2024.pgn
python quality.py /path/to/stockfish Candidates2018.pgn Candidates2022.pgn Candidates2024.pgn --nodes 100000 > quality-100000.json
python quality.py /path/to/stockfish Candidates2018.pgn Candidates2022.pgn Candidates2024.pgn --nodes 400000 > quality-400000.json
```

Main lines total 15,415 plies. Positions are deduplicated within each file by piece placement, turn, castling and en passant. Among 770 checked positions, 253 had at least one adjacent empty king destination defended after the step by exactly one non-checking enemy piece other than a king. A position may contribute several attempts. The algorithm changes only the last arrival of that attacker, requires the same move origin, then replays every later move by exact coordinates with matching role and capture status.

| Source | Attempts | Legal after edit | Same check, material, one relocated piece | Exactly one extra legal reply |
|---|---:|---:|---:|---:|
| 2018 | 123 | 76 | 64 | 30 |
| 2022 | 135 | 92 | 78 | 36 |
| 2024 | 125 | 80 | 64 | 33 |
| Total | 383 | 248 | 206 | 99 |

The last filter requires unchanged castling and en passant rights, and exactly the original set of legal moves plus the proposed escape. It succeeded in 97 distinct checked positions within the files. Searching only the most recent 4, 8 or 16 plies including the edited move found 27, 52 or 72 of the 99 attempts. A separate narrow scan for the White scenario identified 19 consecutive captures on different squares where the first mover acquired an immediate recapture. Only two admitted a substitute capturer that removed every immediate recapture. Both scans test opportunity, not diagnostic accuracy.

### Quality and sensitivity

Stockfish 17.1 ran locally, one thread, 16 MB hash reset between positions, all legal moves in MultiPV. Each attempt used the first strict match in python-chess move order, before any engine scoring. The score perspective here is the side to move. Results are included for [100,000 nodes](quality-100000.json) and [400,000 nodes](quality-400000.json) per position.

| New escape | 100k | 400k |
|---|---:|---:|
| Ranked first | 27/99 | 26/99 |
| Within 50 centipawns when both scores are finite | 49/90 | 46/88 |
| More than 200 centipawns worse when both scores are finite | 23/90 | 24/88 |
| Allows avoidable mate in one, by complete enumeration | 4/99 | 4/99 |

Only 21 moves ranked first at both budgets. A variation of the 2018 position `r1b3k1/pp4p1/2P3qp/2b4P/8/2B5/P3BK2/1R1Q3R w - - 1 22` is an exact warning. White may play 22.Kf3, but 22...Qg4# ends the game. 22.Ke1 avoids immediate mate. A legality comparison is useful only for the claim it actually tests.

## Testing whether the teaching helps

On new cases with similar difficulty and time pressure, record the predicted failure before showing any hint. Count a spontaneous solution or an explicit contradiction against the prediction. If the user opts in, alternate prompts by randomized assignment within matched cases, and give the same corrective proof when needed. Compare later first attempts on unfamiliar positions and natural decisions separately from immediate success. Track skipped prompts and burden. Where opportunities are sparse or recommendations fail, leave the preference unresolved. No causal teaching effect was measured here.
