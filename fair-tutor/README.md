# Can one occasional player tell which aid helps?

**Use direct choice and a brief line by default.** An optional randomized comparison can guide a small, reversible change between two acceptable aids. It takes many more decisions to support an individual causal claim. The numbers here are mathematical calculations and synthetic stress tests. None are measurements of chess players.

## An implementable interaction

1. Ask which recaptures permit a mating reply. Let the player mark either, both or neither, and lock that answer before help. One board is one observation. An optional tap on a predicted mating move gives a checkable clue. An illegal try can lead to the changed square. A legal check with an escape can lead to playing the defense. A mating reply proves existence. A defense defeats only that candidate, so the engine must still check all legal replies to certify no mate. Use the same prompt in both arms if testing these tools.
2. If they request a particular tool, give it. On willing occasions when either tool is acceptable, reserve an unseen matched follow-up, then flip a private coin. Offer a neutral second look or a changed-square cue. Both end with the same short line. A turn as the opponent could replace the cue in a different comparison. Keep the timing, fallback and scoring fixed. Offer the retry independently of correctness to avoid signaling a mistake.
3. Permit one revision before feedback. Count wrong-to-right and right-to-wrong separately. A corrected assisted move can show immediate usability. It cannot establish unaided learning.
4. Use the next session's first independent answer on new material of the same difficulty and mechanism, before further instruction. Shuffle the four answer classes and orientation across a large reserve so progress through a block cannot reveal an answer. This probe can also start the next trial. Allow only one outstanding trial.
5. The primary bit is **a verified correct answer before seven days**. Seven days is illustrative. Choose a horizon that fits the player’s cadence and lock it before the experiment. An incorrect response, explicit skip or missed deadline earns zero. Record response and correctness separately. Settle an expired offer on next launch. If the app is never opened again the device cannot report the outcome. Keep post-assignment refusals under the original offer. Honor an explicit stop immediately. Avoid randomizing a high-burden or suspected harmful tool.

This estimates the effect of **offering** the cue at these willing moments, including its effect on return. Prior lessons can carry over. The new random assignment remains independent given the past. An individual's permanent best policy, their unobserved skill after non-return and treatment effects for people who always decline remain unidentified.

## A tiny policy

`policy.py` uses only the standard library. Persist the dataclass and reserved item locally before showing the offer. The host provides a fresh uniform variate, monotonic ordering of dates and comparable unseen probes. Set `paused=True` on request. Direct tool choices bypass randomization.

```python
from policy import Tutor
from random import random

t = Tutor()
a = t.offer(random(), deadline=7)  # day 0, 0 neutral, 1 cue
t.resolve(now=4, first_try=True)   # or skipped=True or resolve(now=8)
print(t.n, t.probability(), t.offered, t.timely, t.correct)
```

For offer A drawn with probability p, outcome Y and history H, use

```text
D = 2 (A − p) (2Y − 1)
E[D | H] = 4 p (1 − p) × [Pr(Y=1 | A=1,H) − Pr(Y=1 | A=0,H)]
recent ← .94 recent + D
```

Start at p = ½. After eight resolved offers, use ¾ if recent ≥ 3 and ¼ if recent ≤ −3. Otherwise use ½. The half-life is approximately eleven offers. The thresholds are design choices. This rule often tips on noise. Never show it as a learner label. Simple arm totals are descriptive because the probabilities vary with history.

Separate, undiscounted evidence accounts multiply by 1 + .20D and 1 − .20D respectively, starting from one. Under the null of no positive effect at **any** eligible history, the first is a nonnegative supermartingale. Its probability of ever reaching 40 is at most 1/40 by Ville's inequality. The reverse argument applies to harm. This gives ≤5% across both directions for one prespecified comparison under no effect. No resets, new outcomes or subgroup searches are covered. A crossing is historical evidence against a directional null, with no guarantee of present benefit. The code pauses on adverse crossing. That is too slow to serve as a primary safeguard.

If arm a has timely-response probability rₐ and joint-hit probability hₐ, all-attempt latent accuracy can range from hₐ to hₐ + 1 − rₐ. Even with perfect knowledge of these rates, the latent uplift lies anywhere in [h₁ − h₀ − (1 − r₀), h₁ − h₀ + (1 − r₁)] without assumptions about missing outcomes.

## How many decisions?

With fair, independent allocation and a constant offer-level difference Δ, D is ±1 with Pr(+1) = (1 + Δ)/2. Exact chances of selecting the better arm by the sign of the sum, breaking ties fairly, are below. These rates refer to repeated experiments. They provide no individual posterior confidence. The last column is a normal approximation for an 80%-powered, two-sided 5% fixed-horizon test based on this score.

| Δ in points | 8 offers | 16 | 32 | 64 | Offers for 80% correct direction | Approx. offers for a test |
|---|---:|---:|---:|---:|---:|---:|
| 5 | 55% | 58% | 61% | 65% | 283 | 3,138 |
| 10 | 61% | 65% | 71% | 79% | 71 | 783 |
| 20 | 71% | 79% | 87% | 95% | 17 | 194 |
| 30 | 80% | 89% | 96% | 99% | 7 | 85 |

**Why a cleverer algorithm cannot guarantee more.** Consider two equally likely players with constant cue and neutral hit rates (.55, .45) and (.45, .55). Under any adaptive allocation, Z = (2A − 1)(2Y − 1) is +1 with probability .55 for the first player and .45 for the second, regardless of which action is selected. The likelihood ratio of the whole observed history is (.55/.45) raised to the sum of Z. Choosing by the sign of the sum of Z is optimal under equal prior odds and equal mistake costs. Thus the 65.4% success at 16 offers is a hard limit in this example for methods receiving only that binary feedback. Additional observations or credible prior information can change the limit.

A 10-point improvement among respondents becomes 7.5 points if return is unaffected at 75%, with perfect uptake. At one offer per two eligible decisions, that means about 2,786 initial decisions for this test, or 254 for an 80% chance of getting just the direction right under the idealized model. With 40% independent return and 75% independent uptake, the same 10-point per-use effect yields just 3 points at offer level, requiring about 8,719 offers. In the fair-coin reference calculation a 20-point joint gain gives only an 8.8% chance of a positive first evidence crossing by 64 offers. Repeated hints on the same board, squares and legal moves are not independent randomized units.

## Reproduce

Run in a disposable copy of this directory with Python 3.10+ and NumPy. The two calculation scripts replace the CSV files in that copy. The reference run used Python 3.12.14, NumPy 2.3.5 and 16,384 simulated players per world. The policies share latent players and random draws for paired comparisons. No data downloads are needed.

```sh
python3 test.py
python3 power.py
python3 simulate.py --players 16384 --seed 941273
```

- `power.csv` has exact binomial sign probabilities, first-crossing probabilities for a fair coin and the approximate fixed sample size. The evidence calculation propagates probability mass until the first boundary is hit.
- `stress.csv` compares policies at 16, 48, 96 and 180 possible visits. `gain_vs_line_100` is the extra timely correct answers per 100 scheduled follow-ups versus neutral, over everyone initially enrolled. This includes unoffered visits and zeros after permanent exit. `paired_se` measures Monte Carlo error of the difference. Per-offer columns describe the subset still offering. `regret_per_100` measures expected one-step opportunity loss on that policy's own eligible histories. It excludes future carryover and attrition costs.
- `switch.csv` reports probability of choosing the currently better arm in successive disjoint windows, ending at the listed visit. Ties are excluded.

The simulation includes varying initial ability, a staggered skill jump and gradual practice, harder items, greater help seeking after mistakes, imperfect uptake, late probes, and permanent departure. Timely returns occur on day 1 or 4. Late returns occur on day 16. The typical day-one cue increment decays with a five-day half-life and leaves a smaller trace with a twelve-day half-life. An assisted revision is easier with a cue in all worlds. Both the assumptions and the deliberately adverse cases are illustrative.

`line`, `cue` and `coin` are fixed strategies. `last4` favors the arm winning a vote over four recent hits or misses. `pooled` uses all-history add-one-smoothed arm rates. `observed` drops missing outcomes. `revision` optimizes immediate revised correctness. These alternatives choose the favored arm with probability .9. `tilt` implements the policy above. `cap` is a quicker bounded-score alternative. `marker` routes from a visible pre-offer sign assumed predictive in one world only. `oracle` knows the current one-step expected outcome under each action, including latent ability and item difficulty. It has no knowledge of future random draws.

## What the stress test found

Extra timely correct answers per 100 scheduled follow-ups over 180 possible visits, relative to always neutral. Paired Monte Carlo standard errors are at most 0.11. Simulation assumptions matter more than that precision.

| Synthetic world | Cue | Coin | Last 4 | Pooled | Tilt | Cap | Marker | Oracle |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| No effect | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| Stable ±10 points | -0.07 | -0.01 | 0.10 | 0.35 | 0.10 | 0.17 | -0.02 | 1.86 |
| Stable ±30 points | -0.74 | -0.18 | 0.75 | 2.45 | 0.73 | 1.26 | -0.20 | 5.10 |
| ±30 flips after 96 | -0.71 | -0.19 | 0.67 | -0.04 | 0.34 | 0.80 | -0.18 | 5.12 |
| Useful only in middle stage | -1.22 | -0.52 | -0.20 | -0.56 | -0.41 | -0.34 | -0.54 | 2.40 |
| Fast forgetting | -0.24 | -0.06 | 0.23 | 0.84 | 0.22 | 0.41 | -0.07 | 2.89 |
| Benefit starts after next probe | 7.12 | 3.67 | 3.61 | 3.45 | 3.57 | 3.49 | 3.67 | 0.00 |
| Harmful cue | -7.01 | -3.44 | -3.10 | -2.22 | -3.06 | -2.80 | -3.46 | 0.00 |
| Selective return | -12.60 | -7.03 | -6.67 | -5.51 | -6.59 | -6.15 | -7.11 | 0.00 |
| 65% predictive marker | -0.03 | 0.00 | -0.02 | -0.03 | 0.00 | -0.03 | 1.65 | 5.35 |

- At 48 possible visits, about 24 offers have resolved on average. For stable ±10-point day-one differences before missed use and forgetting, pooled gains 0.20 and tilt 0.06 per 100 visits. For ±30, they gain 1.69 and 0.50. Under no effect the tilt already moved at least once for 76.7% of players. No evidence account had crossed by then in that world.
- After a late reversal, pooled chooses the superior arm only 22.9% of the time in the next 12 visits and 33.4% in visits 61–84 after the switch. Tilt gets 43.8% and 57.7%. Last four recovers quickly but leaves much of a stable effect unused.
- A cue can help only during a 42-visit window after each player's skill jump. Every history-only learner loses to neutral in this world. With a cue harmful throughout, optimizing immediate revision loses 5.58 hits per 100. Only 2.7% of tilt histories reach the adverse evidence boundary. Stop on direct burden or refusal long before waiting for evidence.
- Under selective return, always cue raises accuracy among timely respondents from 53.1% to 55.9%, while timely hits per offer fall from 39.9% to 31.6%. The underlying skill effect is zero. A short-probe optimizer also misses a delayed intervention that costs 4.5 points on day one but creates a durable gain after that first follow-up.
- A cue-specific error marker assumed 65% predictive of the better action gains 1.86 per 100 by visit 48 in its own world. Its value comes entirely from that assumption. Verify a proposed marker separately before trusting it.

**Decision.** Default to a useful explanation and honor player requests. If both aids are acceptable, an opt-in two-way comparison can support modest changes in presentation. Neither the nominal thresholds nor any simulated gain establishes that the tool teaches chess. A real delayed-retention claim needs a separately chosen longer outcome and much more data.

[Compare a fixed sequence of hints](../observe-only/README.md) · [Try the recapture bank](../transfer-bank/README.md) · [Other studies and checks](../field-checks/README.md)
