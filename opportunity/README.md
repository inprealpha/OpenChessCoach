# Which check still mates?

The learner has 20 seconds per board to play a mate or choose **No mate in one**. Start each board by showing the opponent's hypothetical move. Keep the player's viewpoint fixed. On a miss, replay the exact legal escape, then let the learner try again. Reveal the other answers only after the learner commits. Use another 30 seconds to replay the tempting check that failed. A wrong check gets a concrete answer such as “The queen can take back on f7.”

The timebox is a design target. A session can use two or three branches. Randomize order, hide SAN suffixes, and vary the number of no-mate cases across sessions to prevent deduction by elimination. Save first attempts separately from retries.

## Two queen examples

These are hypothetical variations drawn from real positions. None of these six preliminary moves occurred in its source game.

**Play White.** Black's queen starts on c7. The game continued 24...Rxe6.

`4rk2/2q2pp1/pp1bQ3/2p5/P6p/4R3/1PPP2P1/2B2R1K b - - 0 24`

| Imagine Black plays | White checks on f7 | White checks on e8 |
|---|---|---|
| Qd8 | Qxf7# | Qxe8+ Qxe8 |
| Qb7 | Qxf7+ Qxf7 | Qxe8# |
| Qd7 | Qxf7+ Qxf7 | Qxe8+ Qxe8 |

**Try another day as Black.** White's queen starts on h7. The game continued 46.g4.

`8/p6Q/2k2pp1/2p2q2/7K/6PP/8/8 w - - 0 46`

| Imagine White plays | Black checks on g5 | Black checks on h5 |
|---|---|---|
| Qh8 | Qg5# | Qh5+ Qxh5 |
| Qh5 | Qg5+ Qxg5 | Qxh5# |
| Qh6 | Qg5+ Qxg5 | Qh5+ Qxh5 |

In both tables the queen can recapture on one square, the other, or both. Every legal reply was tested. Each first or second row has exactly one mate. Each last row has none.

## Can a shortcut solve it?

With only the two named checks in view, always choosing one fixed check scores 4/12 over four deliberately balanced trios. Picking the only check that cannot be immediately recaptured and abstaining otherwise scores 10/12. It solves both queen examples and a knight example perfectly. Success there says little about king escapes.

Test that distinction with `r3r1k1/1p3ppp/p7/2pP4/4b1qP/8/P5PK/2R1R3 w - - 4 29`. White's rook leaves e1. After Rh1, Black has Qxg2# and Qxh4+ permits Kg1. After Rg1, Qxg2+ permits Rxg2 and Qxh4# mates. After Re2, both Rxg2 and Kg1 remain available against their respective checks. The shortcut scores 1/3.

Measure first-attempt mating accuracy and false alarms separately on previously unseen games, with equal time against a group practicing ordinary mate-in-one puzzles. These tests establish legal correctness and candidate yield. Learning and the two-minute target remain untested.

## How often can this run?

I used the first 400 distinct move strings with both ratings 1000–1799 in [the public Lichess CSV](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212). Both colors contributed 23,213 decisions with 665,050 legal choices. The sample is sequential and includes repeated positions.

- 123 decisions in 65 games contained different unique mating replies after two choices plus a third choice with no immediate mate. Only 13 decisions in 12 games actually allowed mate.
- Requiring three quiet moves from one square and both checks legal throughout left 9 decisions in 8 games. No matching trio included the actual move. Treat this as occasional practice.
- Requiring the blank to avoid forced mate in two left 8 decisions in 7 games. The excluded branch allows 22...Qd5 23.Qf8+ Qg8 24.Qxg8#. “No mate in one” has a precise horizon.

The TypeScript function caps all rules calls and tuple probes at 1,500. On 139 prefiltered decisions it found the same 9 matches, returned none 129 times, and hit the cap once. A cap produces no exercise. It tests mate in one only. Work offline and cache results. Warm desktop Node 24 medians across nine runs per example were 5.8–19.3 ms. Phone timing is unknown.

## Reproduce

Use Python 3.12 with `chess==1.11.2`. Run from this chapter's directory. The [four worked examples](trios.json) and [139 prefiltered boards](prefilter.jsonl) are included. Neither command needs an engine or network access.

```sh
python3 -B audit.py < trios.json
python3 -B supply.py
```

The first check tests all 459 candidate replies, every escape to each featured check, all four blank branches and the shortcut score. The second independently enumerates legal replies on the prefiltered boards. It verifies the 123, 13, 9 and 8 position counts above. The 13 count positions where the actual move allowed immediate mate, regardless of whether the opponent found it.

To run the TypeScript exercise, use Node 24 and [OpenChessCoach at `992c048`](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946) with its locked dependencies installed. The script works in a fresh temporary directory. It reproduces the examples with the app’s chess rules, sends them to the independent Python check, tests the work limit and repeats the 139-board comparison. Timing varies by machine.

```sh
bash check.sh /path/to/OpenChessCoach
```

For the full sweep, use the [pinned public CSV](../selection/rebuild/README.md#pinned-inputs) and keep the generated file local.

```sh
python3 -B scan.py /path/to/games.csv 400 > sweep.jsonl
python3 -B supply.py --sweep sweep.jsonl
```

The scan reports total decisions and legal choices to standard error. It writes the 1,198 decisions with at least one possible mate in reply. The prefilter requires a move avoiding immediate mate and excludes positions where one mating reply works against every losing move. The comparison checks the resulting 139 records against the snapshot. Each record uses a one-based source sequence number `i`, zero-based ply `j`, board `b`, played move `a`, legal move count `n` and a map `m` from losing moves to immediate mates. The [public positions](../PROVENANCE.md) can be linked back to the source.
