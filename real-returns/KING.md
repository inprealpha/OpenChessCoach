# Post hoc check of “Could the king stay put?”

After seeing the other comparisons, we tried two automatic fallback rules on the same 827 anchors. Select the earliest eligible position with a legal king move, or additionally require at least two legal moves in total. Keep the earliest eligible position if the preference cannot be met. Neither rule reads the starting answer or any later game. Both preserved all 10,278 explicit eligible cursor choices in this simulation. Seven anchors had no match in the next five games under any rule.

| Among 820 returning accounts | Earliest | King available | King and ≥2 total |
|---|---:|---:|---:|
| First answer differs from anchor | 322 | 329 | 312 |
| At least one differs within five | 573 | 589 | 559 |
| Both answers within later games alone | 478 | 498 | 462 |
| First return has a non-king reply | 71.3% | 70.2% | 73.8% |
| Only one legal move | 81 | 81 | 35 |
| Every legal move works | 56 | 20 | 22 |
| Some legal moves work and others fail | 529 | 556 | 583 |
| First legal move succeeds | 54.6% | 52.4% | 55.2% |
| Uniform random legal move succeeds | 41.1% | 38.5% | 40.1% |
| Eligible plies inspected per matched game | 1.000 | 1.055 | 1.133 |

The king-only preference introduced five forced boards and removed five. The stricter preference removed 46 and introduced none, gaining eight first contrasts while losing 18. Uniform random *position* selection in the prior exploration expected 373 first contrasts, with 104 forced replies. Counts of forced and all-working boards overlap. The inspection cost counts candidates until a preference is met across 2,807 matched games. It does not estimate runtime. No learning outcome was measured.

Reproduce with the inputs in [README](README.md) using `node king.mjs "$PROJECT" "$ARCHIVE"`. The [aggregate](king.json) verifies prior hashes and earliest-selection counts.
