# Matching histories to players · numerical appendix

Generated from [anonymous evidence](evidence.json) by [score.py](score.py). See the [study](README.md) for the questions, exclusions and interpretation.

The first two metrics use 3,384 decisions from 32 accounts with equal weight per account. Lower Brier loss and higher AUC are better. The final two columns count recorded errors on the 124 offers in 128 test games. Each rule would request 461 forecasts.

## Native Stockfish 17.1

| Rule | Brier loss | AUC | Errors | Severe |
| --- | ---: | ---: | ---: | ---: |
| Listed errors only | 0.173018 | 0.627166 | 50 | 28 |
| Overall development weight | 0.143902 | 0.736124 | 57 | 33 |
| Development weight by rating band | 0.143704 | 0.735345 | 58 | 34 |
| Fixed half | 0.143349 | 0.736578 | 57 | 34 |
| Own history | 0.143274 | 0.734993 | 58 | 34 |

| Own minus half | Difference | Paired 95% interval |
| --- | ---: | ---: |
| Brier loss | -0.000076 | [-0.002322, +0.001911] |
| AUC | -0.001586 | [-0.003380, +0.000134] |

Only 5 offers changed across 5 accounts. The next table counts just these changes. A tie means both choices had the same binary outcome.

| Outcome | Only own | Tied | Only half |
| --- | ---: | ---: | ---: |
| Error | 3 | 0 | 2 |
| Severe | 2 | 1 | 2 |

The expected loss after a shuffle equals the loss at the group mean weight plus the dispersion penalty. The last column is the smoothed fraction of 200,000 random assignments at least as accurate as the original matching.

| Shuffle | Expected loss | At mean weight | Penalty | Expected minus own | Lower tail |
| --- | ---: | ---: | ---: | ---: | ---: |
| All players | 0.145620 | 0.143947 | 0.001673 | +0.002346 | 0.650% |
| Within rating band | 0.144344 | 0.143488 | 0.000855 | +0.001070 | 5.572% |

| History check | Accounts | Brier loss, own minus half |
| --- | ---: | ---: |
| No timing overlap | 31 | -0.000160 |
| Also eight reviewable games | 27 | -0.000933 |

## Stockfish 18 Lite at depth 10

| Rule | Brier loss | AUC | Errors | Severe |
| --- | ---: | ---: | ---: | ---: |
| Listed errors only | 0.162089 | 0.676311 | 60 | 24 |
| Overall development weight | 0.129598 | 0.792190 | 67 | 30 |
| Development weight by rating band | 0.129132 | 0.791910 | 68 | 31 |
| Fixed half | 0.129321 | 0.793178 | 68 | 30 |
| Own history | 0.128143 | 0.791536 | 69 | 32 |

| Own minus half | Difference | Paired 95% interval |
| --- | ---: | ---: |
| Brier loss | -0.001179 | [-0.002748, +0.000295] |
| AUC | -0.001642 | [-0.003402, +0.000083] |

Only 5 offers changed across 5 accounts. The next table counts just these changes. A tie means both choices had the same binary outcome.

| Outcome | Only own | Tied | Only half |
| --- | ---: | ---: | ---: |
| Error | 3 | 0 | 2 |
| Severe | 3 | 1 | 1 |

The expected loss after a shuffle equals the loss at the group mean weight plus the dispersion penalty. The last column is the smoothed fraction of 200,000 random assignments at least as accurate as the original matching.

| Shuffle | Expected loss | At mean weight | Penalty | Expected minus own | Lower tail |
| --- | ---: | ---: | ---: | ---: | ---: |
| All players | 0.131301 | 0.129628 | 0.001673 | +0.003159 | 0.026% |
| Within rating band | 0.129454 | 0.128598 | 0.000855 | +0.001311 | 2.321% |

| History check | Accounts | Brier loss, own minus half |
| --- | ---: | ---: |
| No timing overlap | 31 | -0.001229 |
| Also eight reviewable games | 27 | -0.001723 |
