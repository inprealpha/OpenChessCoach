# Cost of choosing a check

At `c492a86`, the matcher validates the recorded line once before looking for a turn. **When several checks fail the preference, screen legal replies before building the prompts.** On a constructed 16-check line where the king could never move, this reduced the Chromium median from 3.7–3.8 to 1.2 ms. Earliest took 1.0 ms. Both preferences returned the same first check. There is little timing evidence here to choose between the two teaching policies.

## Whole call in offline Chromium 141

Each cell gives p50 / p95 in milliseconds. “King” asks for any legal king move. “Strict” also requires two or more legal replies in total. The first pair builds the full choice at each candidate. The screened pair tests legal moves first, builds the choice through the original rules for any preferred match, and runs the original fallback if none qualifies. All four variants give an eligible cursor priority and change only the automatic choice for “Could the king stay put?”.

| Input | Earliest | King | Strict | King screened | Strict screened |
|---|---:|---:|---:|---:|---:|
| Italian, 48 plies | 1.4 / 1.9 | 1.5 / 2.2 | 1.5 / 1.9 | 1.5 / 2.0 | 1.5 / 2.1 |
| First check has no king move, 15 plies | 0.4 / 0.6 | 0.7 / 1.0 | 0.7 / 1.0 | 0.5 / 0.7 | 0.5 / 0.7 |
| First check forces king, 11 plies | 0.4 / 0.5 | 0.4 / 0.6 | 0.5 / 0.7 | 0.4 / 0.5 | 0.3 / 0.5 |
| One final check, 299 plies | 2.9 / 3.7 | 2.8 / 3.7 | 2.9 / 3.9 | 2.8 / 3.7 | 2.8 / 3.6 |
| No check, 298 plies | 2.7 / 3.5 | 2.8 / 3.4 | 2.8 / 3.4 | 2.8 / 3.6 | 2.8 / 3.6 |
| 16 checks, no king move | 1.0 / 1.3 | 3.7 / 4.8 | 3.8 / 4.8 | 1.2 / 1.6 | 1.2 / 1.6 |
| 16 checks, king always forced | 0.9 / 1.3 | 0.9 / 1.2 | 1.9 / 2.3 | 0.9 / 1.2 | 1.0 / 1.3 |
| No king move, ply 61 selected | 1.0 / 1.4 | 1.0 / 1.3 | 1.0 / 1.3 | 1.1 / 1.4 | 1.0 / 1.4 |

Node 24.22.3 agreed on the main result. The 16-check line with no king move took 1.13 ms at the median for earliest, 3.98 ms for King, 3.91 ms for Strict and 1.28 ms for either screened variant. The two stress lines are 96 plies each, constructed to exhaust a preference. They give no estimate of prevalence or upper bound. The Italian and two short fragments are public CC0 fixtures from the repository. The long line comes from its game-question test.

## What changes for a Player

In the 15-ply fragment, both preferences switch from ply 9 to 13. In the 11-ply fragment only strict switches from 9 to 11. Changing the chosen ply changes the cost of constructing its prompts too. Timings include controls with those later plies explicitly selected. A separate seven-ply check gives three distinct targets, 1, 5 and 7. No policy consults a previous answer or an Engine line.

At this revision, Learn derives the offer when it has a saved question and an active Review supplies the matcher. Review passes the decision or current cursor, and rejects a different ply during a variation. See `App.svelte:170`, `screens/Learn.svelte:40` and `screens/Review.svelte:737–740` in `packages/web/src`. The Italian fixture exercises the matcher directly. The sample route itself is excluded by Review.

## Reproduce and audit

Run on Linux with Node 24, git, tar, taskset, the matching workspace dependencies and Playwright Chromium installed. Set `CPU` to an available logical CPU or omit it. The wrapper uses a temporary git archive in /dev/shm and leaves the checkout alone.

```sh
node check.mjs
RAW=1 bash run.sh /path/to/checkout > repeat.json
node check.mjs repeat.json
```

The run used one logical CPU on an AMD EPYC 9V45, 30 warm-ups and 200 measured calls for each of five variants and 11 inputs per runtime. Each round reuses the same inputs, varying case order by a fixed seed. In each 10-round block, every variant occupies every slot twice and precedes every other variant twice. Quantiles use nearest rank. The JSON includes hashes, selected plies, candidate counts, paired differences against earliest, and compressed microsecond observations. Each candidate lists its ply, legal king moves and total legal moves as counts. The checker recalculates all timing summaries.

All 23 tests in the two focused files passed for each implementation (115 executions). Each runtime also passed 669 comparisons including complete returned objects, eligible cursors, other questions, and a corrupt suffix. Each timed call rechecks the chosen ply after stopping its timer.

The browser ran a local Vite bundle on an offline blank page. The timer covers synchronous `matchInGame` including validation and prompt creation. It excludes importing, UI work, network and persistence. This is one warm host with 0.1 ms browser timer increments. Small gaps can reflect rounding or scheduling. The results do not measure phone performance, total time to display the offer, or learning.
