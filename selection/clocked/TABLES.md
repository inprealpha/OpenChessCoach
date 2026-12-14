# Recorded errors found in 1,280 games

One assigned player per game, with 640 games of each speed and 320 games in each pregame rating band. Each of the 64 combinations of month, speed and band contributes 20 games. Every assignment yielded a turn. All differences below are in **percentage points** unless expressed as counts. Positive values favor the first rule named.

## Paired outcomes

“Half only” counts games in which only half credit found the indicated outcome. “Listed only” reverses that comparison. The interval is the exact empirical percentile interval for a bootstrap of paired games within each of the 64 cells.

| Outcome | Half only | Listed only | Net | Gain | Paired 95% interval |
|---|---:|---:|---:|---:|---:|
| Inaccuracy or worse | 85 | 21 | +64 | +5.00 | +3.52 to +6.56 |
| Mistake or worse | 80 | 24 | +56 | +4.38 | +2.89 to +5.86 |
| Both turns above 30 seconds¹ | 83 | 21 | +62 | +4.84 | +3.36 to +6.33 |

¹ Counts the error difference only when the player had over 30 seconds on both selected turns. Every other assignment contributes zero to this row. The denominator remains 1,280.

## Selection rules

An error means Inaccuracy or worse. Severe means Mistake or worse. Unlisted counts how often the recorded move fell outside the candidate list at the chosen turn. Mean loss is the average decline in engine winning chance for that move, in chance points.

| Selector | Errors | Error rate | Severe | Severe rate | Unlisted | Mean loss |
|---|---:|---:|---:|---:|---:|---:|
| Listed errors | 681 | 53.20% | 513 | 40.08% | 231 | 10.34 |
| Half credit | 745 | 58.20% | 569 | 44.45% | 324 | 11.54 |
| 484/889 credit | 750 | 58.59% | 573 | 44.77% | 334 | 11.70 |
| Listed at 1500 | 675 | 52.73% | 515 | 40.23% | 244 | 10.49 |
| Half at 1500 | 734 | 57.34% | 564 | 44.06% | 327 | 11.51 |
| First shortlisted turn | 502 | 39.22% | 416 | 32.50% | 260 | 8.92 |
| Uniform eligible turn | 315 | 24.61% | 201 | 15.70% | 341 | 4.64 |

The first shortlisted turn minimizes the number of listed sound choices divided by the number of legal moves. The uniform control uses a deterministic draw across all eligible turns. The 484/889 control uses the same listed-error requirement as half credit. At 1500, both player and opponent inputs are fixed. If a profile supplies another known rating the app may use that instead.

## Descriptive comparisons

The first and second counts are games where the first or second selector alone found an error. Same turn counts identical selections.

| First selector | Second selector | First only | Second only | Same turn | Gain |
|---|---|---:|---:|---:|---:|
| Half credit | First shortlisted turn | 318 | 75 | 440 | +18.98 |
| Half credit | Uniform eligible turn | 532 | 102 | 75 | +33.59 |
| 484/889 credit | Listed errors | 92 | 23 | 1,015 | +5.39 |
| Half credit | 484/889 credit | 2 | 7 | 1,253 | −0.39 |
| Half at 1500 | Listed at 1500 | 80 | 21 | 1,037 | +4.61 |
| Half credit | Half at 1500 | 29 | 18 | 1,156 | +0.86 |
| Listed errors | Listed at 1500 | 24 | 18 | 1,158 | +0.47 |

## Speed, rating and collection windows

Each row compares half credit with listed errors at the recorded pregame ratings. Half and Listed are the numbers of games in which each rule found an error. Each grouping partitions the same 1,280 games. Within-group estimates are descriptive and do not establish a difference between groups.

| Speed | Games | Half | Listed | Half only | Listed only | Net | Gain |
|---|---:|---:|---:|---:|---:|---:|---:|
| Blitz | 640 | 379 | 348 | 42 | 11 | +31 | +4.84 |
| Rapid | 640 | 366 | 333 | 43 | 10 | +33 | +5.16 |

| Rating | Games | Half | Listed | Half only | Listed only | Net | Gain |
|---|---:|---:|---:|---:|---:|---:|---:|
| Below 1200 | 320 | 198 | 187 | 18 | 7 | +11 | +3.44 |
| 1200–1499 | 320 | 209 | 183 | 27 | 1 | +26 | +8.13 |
| 1500–1799 | 320 | 179 | 163 | 23 | 7 | +16 | +5.00 |
| 1800+ | 320 | 159 | 148 | 17 | 6 | +11 | +3.44 |

| Archive window | Games | Half | Listed | Half only | Listed only | Net | Gain |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2022-02 | 160 | 92 | 82 | 12 | 2 | +10 | +6.25 |
| 2022-08 | 160 | 96 | 85 | 13 | 2 | +11 | +6.88 |
| 2023-05 | 160 | 96 | 87 | 11 | 2 | +9 | +5.63 |
| 2023-11 | 160 | 91 | 88 | 7 | 4 | +3 | +1.88 |
| 2024-03 | 160 | 94 | 90 | 7 | 3 | +4 | +2.50 |
| 2024-09 | 160 | 101 | 89 | 14 | 2 | +12 | +7.50 |
| 2025-04 | 160 | 83 | 79 | 6 | 2 | +4 | +2.50 |
| 2025-10 | 160 | 92 | 81 | 15 | 4 | +11 | +6.88 |

Weighting each cell’s difference by the number of eligible game sides in the sampled windows after historical exclusions gives **+5.20 points**. This changes the speed, rating and window mix. It cannot establish how app users are distributed.

## Clock decomposition

Low means 30 seconds or less on the player’s clock before the turn. Contribution divides the net gain in each group by the full sample. The groups with a low clock are too small for a reliable estimate of the effect under time pressure.

| Which chosen turns were low | Games | Half only | Listed only | Net | Contribution |
|---|---:|---:|---:|---:|---:|
| Neither | 1,265 | 83 | 21 | 62 | +4.84 |
| Both | 9 | 0 | 0 | 0 | 0.00 |
| Half credit only | 4 | 1 | 0 | 1 | +0.08 |
| Listed errors only | 2 | 1 | 0 | 1 | +0.08 |
| Clock unknown | 0 | 0 | 0 | 0 | 0.00 |
| No turn | 0 | 0 | 0 | 0 | 0.00 |

In the 1,265 games with both turns above 30 seconds, the conditional difference was +4.90 points. The corresponding contribution to the full sample was +4.84 points.

## Sample and computation

The eight windows yielded 115,588 complete PGNs. Of 70,834 eligible games, 70,055 survived prior-source exclusions. The balanced sample included 2,560 distinct handles and 86,456 plies. The pre-engine screen allowed up to 38,009 turns. Stockfish 18 Lite searched 37,439 roots. The comparison used 4,836 shared forecasts at actual ratings and the separate fixed-rating check. Native Stockfish 17.1 judged 3,517 distinct selected turns across all controls, reusing judgments for identical choices.

[Decision](README.md) · [Source counts](cells.csv) · [Locked summary](evidence.json) · [Reproduction](REPRODUCE.md)
