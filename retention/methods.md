# Reproducing the three checks

## Check the published counts

Run `python3 -B check.py` with Python 3.10 or later. This standard-library check recalculates the capture counts, early and late rates, recovery and 1,000 within-player shuffles in the third study. It also checks the two published totals for reply pairs against the aggregate table. The first two studies and the original engine labels require the full procedure below.

[Reduced outcomes](outcomes.json.gz) contains 100 lists, one per account in the shuffle order. Each entry gives the game number from 1 to 20, capture code, severe-miss flag at depth 7, severe-miss flag at depth 10 and a list of eligible later rows. Code 0 is a noncapture, 1 is the selected capture, 2 is another capture on the selected square and 3 is a capture on another square. Later rows are zero-based indices within that account. The indices encode the different opening, different target square and two-calendar-day criteria. The reduced data allow arithmetic checks without exposing the dates or game scores.

## Rebuild from the source

Run the script from a terminal with Python 3.12, the chess package (tested at 2.0.0), a local Stockfish 17.1 executable and the original public [Lichess games CSV](https://github.com/gevorgmarg1/chess-game-dataset-lichess/blob/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212/games.csv). The program reads the file locally, uses one engine thread and emits only aggregate JSON. It does not download anything.

```sh
python reproduce.py /path/to/games.csv /path/to/stockfish > my-results.json
```

| Input | SHA-256 used here |
|---|---|
| CSV | `e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129` |
| Engine binary | `38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6` |

## Selection and engine

Deduplicate rated games of at least 20 plies by game key and then identical move text per player. Retain games in which that player's rating was 1100–1899. Sort by recorded start time, breaking ties with a hash of the move text. Keep the first 20 for each of 224 eligible players. A deterministic hash of their game histories selects the 100 used for the last two checks. Five- and ten-game results are prefixes of these same active histories. The 4,480 player-game slots include 4,473 distinct game IDs. See [provenance and overlap](../PROVENANCE.md). Timestamps can be rounded and time controls vary. A day gap means a gap in recorded UTC calendar dates.

Each board is deduplicated within a player and check using placement, turn, castling and en passant. Start after at least 10 plies. The tests exclude en passant and promotion captures as triggers. Stockfish uses 16 MiB hash and three root lines at completed depths 7 and 10, resetting between positions. A move outside the listed lines is evaluated from its child with one line where specified. Discard bounded, incomplete, duplicate or unordered result sets. This replaces a discarded pilot with interrupted node-limited searches. Depth agreement screens for fragility and does not certify optimality. The script evaluates positions without repetition histories.

## 1. Two recaptures

After an opposing capture the player must be out of check with exactly two legal nonpromoting recaptures. Require an absolute best evaluation within 400 centipawns, one listed recapture within 40 of the best and the other at least 120 behind that recapture. Require the same preference at both depths. For the stored-only subset, the weaker option must appear in the three lines or have been played, making its child evaluation available. The broader count uses extra searches for unplayed options. Historical replay is evaluated when one of the two was played. Other legal moves may be sound.

A pair starts with a played weaker option and requires a clear second choice in another game on a different square. A later pair additionally requires another opening code and at least two calendar days. These are retrospective opportunity counts, not first tries in an app.

## 2. Reply after a capture

After the player's own non-checking capture, require that the opponent has a legal recapture, at least two legal checks or captures in total, and a recorded response. The best reply must be 120 centipawns ahead of the runner-up with its evaluation between −400 and +800 from the opponent's perspective. Keep the same best reply at both depths. Recheck the unplayed subset at depth 13. The source can be any qualifying capture. Its paired target must have an unplayed answer and a different game, opening code, original capture square and answer destination.

The pair counts in `players` require no ordering. The `first_later` counts keep one qualifying target per player, after its source by at least two recorded UTC calendar days. At 20 games, these sum to 51 across reply classes. The source may come from any qualifying position. The procedure checks availability retrospectively.

The four reply classes prioritize taking back, then giving check, then another capture, then a quiet move. Static exchange scores material won after alternating least-valued legal recaptures on the target, allowing either side to stop. Break ties by check, immediate recapture, victim value and lower attacker value. Remaining ties get fractional credit. The exclusion variant removes the recorded game reply before ranking. It is a deliberate memory exploit. These heuristics are diagnostic baselines, not simulated people.

## 3. Unprompted decisions

Take the first eligible decision in each game before reading the move. Out of check, the player can take a piece at least as valuable as the attacker without giving check. A recapture and at least two opposing checks or captures are available after that candidate. Break candidate ties lexically. If the first board was already sampled for this player, omit the game. Keep absolute starting evaluations within 400 at both depths. Mark a loss of at least 120 centipawns against the best move at depth 10, evaluating the actual child if unlisted. Also report the subset where both depths agree on this binary label.

The capture split in `results.json` compares **any capture with a noncapture**. Of 761 captures, 575 matched the selected candidate, 186 used a different move and 129 of the latter took on another square. The field `severe_if_declined` covers only the 937 noncaptures. The primary error rate includes all choices. The opening code used to compare later games comes from the completed game. It can reflect moves played after the decision.

Compare mean per-player error rates in games 1–10 and 11–20. Repeat after selecting players with one or two initial errors. For the recovery check, use each player's first error and first subsequent opportunity in another opening on another candidate target at least two calendar days later. Shuffle outcomes within each player 1,000 times with a fixed seed, preserving their slot dates, openings, squares and error totals. The 2.5th and 97.5th percentiles describe the shuffled distribution. These are not confidence intervals for training effects. JSON rate triples are count, denominator and percent.

The dated public histories have no recorded intervention. A later good move could reflect ordinary variation, different difficulty or genuine learning. None of these checks establish a causal effect, a calibrated cut score, or a supply guarantee for a new player.
