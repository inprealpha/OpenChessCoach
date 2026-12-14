# Reproduce the chess exercise audit

The [study directory](study/) contains the frozen inputs, Python scripts and measurements. All game and player references are numeric study indices. The table contains positions, moves, evaluations and policy predictions. The original source games, player names, external identifiers, model files and engine binary are unnecessary for replaying the measurements. Positions and study indices remain linkable to the [public source](../PROVENANCE.md). Treat these examples as retired material for readers who have seen the answers.

## How the two tactical samples relate

The 255 ordinary and 57 correction assignments here were retained before the [mentor chapter](../mentor/README.md) applied its additional two-sided move-quality screen. This chapter uses the earlier 312 to stress-test the grader. Its two-direction check caps each wrong move at +90 centipawns for the player. The mentor chapter also checks the two child positions and allows the reverse wrong move to score up to +160. Its 46 qualifying assignments cover 45 distinct games. The 44 here count assignments under this chapter’s own rule. They come from the same pool of examples.

## Quick checks

Run from the study directory with Python 3.12 and the chess library in [requirements.txt](study/requirements.txt). The first command proves the legal claims for the rook exercise. The second replays the evidence, checks the counts and regenerates [the short trial results](study/trial_summary.json). Neither command runs a chess engine.

```sh
python3 proof.py
python3 audit.py
```

The following commands reconstruct the aggregate tables from the saved judgments. The optional board renderer requires matplotlib.

```sh
python3 counter.py
python3 summarize.py
python3 summarize.py duel
python3 symmetric.py summary
python3 verify_duels.py summary
```

## Full rerun

Supply a local Stockfish 17.1 executable on PATH or set the STOCKFISH environment variable to its location. The original binary had SHA-256 digest `38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6`. Engine searches used one thread, a 16 MiB hash and a cleared transposition table before each search. Other builds may produce different results. The `evaluate.py test` command checks one stored engine output for exact agreement.

Copy just the Python scripts and [cases.jsonl](study/cases.jsonl) to an empty directory and run the commands below there. Several scripts resume existing row files, so an empty directory is important for a fresh run. The supplied cases contain the original 50,000-node labels, policy predictions and 150,000-node two-action evaluations. These are fixed study inputs. The commands regenerate the independent tests and judgments.

```sh
python3 proof.py
python3 counter.py
python3 generate.py
python3 evaluate.py test
python3 evaluate.py
python3 summarize.py
python3 duel.py make
python3 duel.py
python3 summarize.py duel
python3 symmetric.py
python3 verify_duels.py
python3 examples.py
python3 contrasts.py
python3 trial.py
python3 trial.py check
python3 trial_deep.py
python3 checks.py
python3 audit.py
```

## What the files contain

| Evidence | Interpretation |
|---|---|
| [Two-choice results](study/pair_summary.json) and [individual scores](study/pair_scores.jsonl) | Half credit for tied branches, equal probability across tied replies. |
| [Legal menus](study/menu.jsonl) | All legal first moves. An action must preserve its coordinates, moving piece type, captured piece type and en passant status. A fixed SHA-256 order breaks ties in open play. |
| [Open results](study/open_summary.json) and [judgments](study/graded.jsonl) | An answer failing an early gate receives no credit. Later searches can be absent. The intervals resample 32 player identifiers in 5,000 draws. |
| [Two-action proposals](study/duels.jsonl) and [initial grades](study/duel_grades.jsonl) | An exploratory 50,000-node test in each direction. A missing tactical candidate counts as an abstention. |
| [Symmetric checks](study/symmetric.jsonl) and [summary](study/symmetric_summary.json) | Rechecks the historical setup under the same 150,000-node conditions as its alternate. |
| [Final two-action grades](study/verified_duels.jsonl) and [summary](study/verified_duels_summary.json) | Both directions evaluated at 150,000 nodes on the 44 cases that passed the symmetric checks. |
| [Stress cases](study/examples.jsonl) and [two short trials](study/contrast_examples.jsonl) | Retrospectively selected examples checked at 350,000 nodes. The example identifiers end in player, game and half-move indices. |
| [Short trial screen](study/trial_screen.jsonl) and [deeper searches](study/trial_deep.jsonl) | All 287 legal first moves, White alternatives and Black replies across two examples received 50,000 nodes per move. Plausible contenders received 350,000 nodes. |
| [Legal proof](study/proof.json), [eight checks](study/checks.json) and [six evasions](study/evasions.json) | Exhaustive move legality, followed by separate 350,000-node checks of the discovered checks and captures after each evasion. |

The deeper short-trial screen included initial moves within 300 centipawns of the best preliminary result, selected decoys, the top four White alternatives plus all within 225 centipawns, and the top three Black replies plus all scoring at least +45 and the queen-capture decoy. All eight discovered checks were also examined separately. Every potential pass at the preliminary budget was checked again against the deeper reference values.

A free White alternative receives credit when its restricted score is within 90 centipawns of the best unrestricted search and at least −170 for White. A Black punishment must score at least −90 for Black, cost White at least 170 relative to its best alternative, and come within 90 of the best reply. The larger open-play audit used a looser primary reply rule and separately reports the stricter check. These are grading conventions. Only move legality and exhaustive finite tactical branches are proved.

The two examples have study indices 23/7/69 and 29/3/31. The former is the rook trial. The latter begins with the position below.

```
r2q1rk1/ppp2pp1/4pBnp/8/3PR3/1PP2N2/P4PPP/R2Q2K1 b - - 0 15
```

After 15...gxf6, 16.Ne5? fxe5 loses the knight and 16.Nh4 is viable. After 15...Qxf6, 16.Ne5 is viable and 16.Nh4? Nxh4 wins a knight. If White recaptures, 17.Rxh4 Qxh4 wins the rook. The full marks and alternate moves are in [trial_summary.json](study/trial_summary.json).
