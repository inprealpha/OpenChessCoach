# Methods and reproduction

[Main research appendix](README.md) · [Simulation](study.py) · [Exact probabilities](power.py) · [Tests](test_research.py)

## What can be identified

Let an opportunity begin after eligibility and the lesson content have been fixed. The learner has a history including their current goal, familiarity, observed readiness and earlier assignments. Let A mean Find first and B mean Show first. For each order, define a binary outcome Y for the first independent attempt on a reserved new item at the target delay. Let R indicate whether this outcome was actually observed. The protocol must specify the same target measurement even for a person who does not return. If no meaningful outcome can be defined for them, restrict the question to the observable joint event of returning and passing.

The target for a single comparison is the conditional mean difference in Y between offers B and A given the pre-assignment history. It includes downstream use of help following an offer. Average these conditional contrasts over the eligible histories actually encountered by the learner. This is a short-run effect of the offer. It does not identify the effect of forcing compliance, a lifelong trait, an isolated effect after intervening instruction or the value of switching all future decisions to one policy.

A private independent fair coin at each eligible opportunity removes selection into the order. The eligibility decision, item selection and scoring version must precede the draw. Delayed responses close before another experimental draw. Earlier learning can carry over and change the next history. That makes the next decision different. A comparison of two whole coaching policies requires a separate design.

### Unknown outcomes and conservative inference

For arm j, write sⱼ for the probability of an observed pass and mⱼ for the probability of an unknown outcome. Then the true pass probability lies between sⱼ and sⱼ + mⱼ. The possible B-minus-A contrast runs from sᴮ − sᴬ − mᴬ through sᴮ + mᴮ − sᴬ. These are population bounds before finite-sample error. With variable observation rates, simply computing the difference among returnees answers another question.

Consider one sign W favorable to B. It is one for an observed B pass or an observed A failure. All other records give zero. Put X = 2W − 1. Under independent fair assignment, its conditional expectation given history is

```text
E[X] = P(observed pass under B) + P(observed failure under A) − 1
     = sᴮ − sᴬ − mᴬ
     ≤ E[Y under B] − E[Y under A].
```

Reverse the construction for a favorable sign for A. A missing outcome contributes −1 to both signed scores. This is conservative evidence accounting. The player's actual attempt remains ungraded.

The difference between X and its conditional expectation is a martingale difference with conditional range of length two. A one-sided Hoeffding bound gives a lower limit on the average historical contrast at a scheduled look with n closed assignments.

```text
lower limit = 2 × favorable signs / n − 1 − sqrt(2 × log(1 / alpha) / n)
```

Spend 0.005 per direction at 12 and 0.020 per direction at 50. The union bound spends at most 0.05 across both directions and both looks for this single registered contrast. A lower limit above 0.05 triggers a candidate order. The radii are approximately 0.940 and 0.396. The resulting thresholds are 12 and 37 signs. The algorithm can abstain permanently.

This bound requires trustworthy assignment, consistent scoring and an outcome for each assignment, including explicit unknowns. It covers the decision process over its prespecified looks, without conditioning on the learner reaching the last look. For an interrupted sequence, extend centered increments by zero after stopping. There is no license to repeatedly restart an unsuccessful comparison, search many families, adapt assignment odds within this test or interpret the result as a guarantee for future contexts.

[The demonstration ledger](policy.py) keeps one pending opaque assignment, supports idempotent retries, closes late or invalid observations as unknown, prevents overlapping windows and erases its state. Its caller must persist the draw before delivery, enforce permissions, validate trusted dates and first attempts, stop an invalidated contrast, close abandoned windows and delete upstream data on withdrawal. It is an in-memory reference implementation.

### Exact power example

For independent opportunities with a stable true difference d and complete coverage, each sign favors B with probability (1+d)/2. For the ideal single-look comparison against zero, take the smallest integer c whose upper tail under Binomial(n, 0.5) is at most 0.025 per direction. No such c exists at n = 3. At 12, c = 10. At 50, c = 33.

| True B advantage | Single look by 12, full coverage | Single look by 50, full coverage | Conservative rule by 50, full coverage | Conservative rule by 50, 72% coverage |
|---|---:|---:|---:|---:|
| 0 points | 1.93% | 1.64% | 0.070% | 0.00048% |
| 5 points | 2.89% | 3.74% | 0.194% | 0.00087% |
| 10 points | 4.21% | 7.65% | 0.517% | 0.00157% |
| 20 points | 8.34% | 23.69% | 2.953% | 0.00520% |
| 40 points | 25.28% | 78.22% | 33.101% | 0.08282% |

Each entry is the chance of recommending B. At zero the direction is arbitrary and the total chance of either recommendation is twice the reported value. The conservative calculation enumerates both possible early stopping directions and the remaining 38 signs. For this power example only, a common independent return probability r multiplies the probability of a favorable sign in either direction by r. Even as n increases, the expected signed score is r(1+d) − 1. At r = 0.72, clearing a five-point margin in expectation requires d above 45.8 points under these assumptions. Missingness can dominate precision.

A rough normal approximation for two equally sized independent groups near 50% pass rates, a two-sided 5% level and 80% power gives about 3,140 total observations for a five-point contrast and 785 for ten points. This planning illustration ignores clustering, drift, multiple comparisons and attrition. It is a warning against designing a personal coach around high-powered individual significance tests.

## Stress-test design

The main run uses eight seeds with 4,000 independent synthetic learners each. Each learner is copied across all policies using common exogenous draws, including the same topic, task difficulty, motivation, attendance uniforms, preference, dropout uniforms and action coins. Different policy histories still change what the player sees, learns and reports. Separate random streams supply action coins and four-week feedback. All policies always honor hard requests. No real game data is used.

An initial exploratory run used four other seeds, nine worlds and twelve policies. After observing failures under drift, selective return and conflicting horizons, the revised run added four-week feedback, an inverted readiness rule environment and sparse visits. The main run uses fresh seeds. New random draws reduce Monte Carlo overfitting. They leave the choice of simulated assumptions unvalidated.

### Dynamics

- Five topics have distinct baseline probabilities b, correlated within each learner. Each week samples one topic. A pretest samples a binary readiness signal from current memory plus task difficulty. About 15% of attended episodes have a hard request. These episodes affect memory and attendance but are excluded from policy learning.
- In most worlds the base attendance chance is 0.75 and the base return chance is 0.72, each modulated by motivation. There is a 0.0045 chance of permanent exit per attended week. All learners remain in the primary denominator after exit. No more lessons take place after exit.
- Let M be the current selected topic probability. The lesson changes it to M + (1 − M)g. The central gain is drawn once per learner between 0.205 and 0.275. Show and Find add or subtract half the specified contrast d from that gain, clipped to [0.015, 0.60]. Thus d acts on the remaining headroom. It is not a percentage point effect on all positions.
- Memory above baseline decays exponentially with a personal half-life of 28–84 days, halved in the sparse world. The immediate task gives Show a 0.22 probability boost before clipping. The independent early test occurs after 2–6 days with new difficulty noise. Of those missing its window, 40% are flagged late and excluded. A four-week alternative sees the original topic before that week's lesson. Other exposures can intervene. The last four weeks of those outcomes remain pending.
- Each attended episode has an 18% chance of a same-topic game opportunity. Imports are more likely after an error. This intentionally simple generator does not simulate legal games. It tests the consequences of rare and selectively reported opportunities.

### Worlds

The code draws a latent direction u equal to +1 or −1 with equal probability and a multiplier v uniform from 0.65 to 1.35. These labels are invisible to the learner policies. The privileged benchmark uses their resulting effect. The worlds are constructed counterexamples to general claims.

| World | Assumption that changes |
|---|---|
| null | d = 0. Immediate help still changes the observed practice answer. |
| weak | d = 0.085uv. The soft preference agrees with the direction 60% of the time. |
| global | d = 0.10v. Show always improves the durable update. |
| strong | d = 0.32uv. The stable best choice differs across players. |
| readiness | d = +0.34 after a miss or −0.34 after a pass, plus 0.045u. |
| inverted | Reverse the pretest relationship. |
| drift | Reverse the strong individual effect once, between weeks indexed 34 and 58. |
| selective | d = −0.12 + 0.03u. Show return is 97% after a pass and 23% after a failure. Find return is 65% and 90%. Exit probability is higher with Show. |
| reversal | d = −0.22v, with a temporary 0.24 early probability advantage for Show before clipping. |
| fatigue | Weak effects, 85% preference agreement, reduced return and greater exit after a preference mismatch. |
| sparse | Weak effects, 0.24 base attendance, 0.45 base early return, shorter half-life and 2% exit per visit. |

### Policy definitions

- **find, show, coin, preference and readiness** are the plain controls. Readiness gives Show after a failed pretest and Find otherwise.
- **immediate, complete, games and later** choose the larger add-one smoothed success proportion 80% of the time and otherwise randomize. They respectively observe practice answers, returned early probes, supplied games and returned four-week probes. Unavailable responses add no count. The four-week learner receives no early feedback. The early outcomes reported for it are simulated diagnostics.
- **matched** randomizes the first order in each pretest stratum and uses the opposite order next in that stratum. After ten completed pairs, the majority of fully observed discordant pairs determines the default. Ties yield fair rotation. Selective completion and carryover can bias this heuristic.
- **soft** maintains a separate score per readiness state. Let P denote the known probability of Show and Z the joint return-and-pass indicator. The contribution is (1[Show] − P)(Z − 0.45) / (P(1 − P)). Divide the accumulated score by the accumulated count plus 12, discount both accumulated quantities by 0.96 each week, then set the next Show probability to 0.5 + 0.2 tanh(estimate / 0.08). This limits adaptation to 30–70%. Centering uses randomization to target the joint event. It cannot separate selection from learning.
- **guarded** uses the conservative registered comparison. After either crossing, it follows the suggested default. Upon abstention at 50, the simulated control continues neutral rotation without further testing. The practical recommendation is to stop testing and restore user choice.
- **oracle30** has privileged information about which order gives the larger isolated 30-day topic probability. It ignores future dropout and preference cost. It is an intentionally unrealistic comparison, with no claim to maximize long-run welfare.

### Reading the files

[study.csv](study.csv) contains one row per policy and world. The primary metric, `mean_skill_pp`, averages 100 × (M − b) over topics, week ends and **all original learners**. The difference from fair rotation is `delta_coin_pp`. Its standard error is the sample standard deviation of within-learner paired differences divided by the square root of the number of learners. The minimum and maximum seed differences show run-to-run variation. Each world reuses the same seeds. These errors do not quantify uncertainty in the simulator or chess efficacy.

`later_skill_pp` covers the second half of the calendar. `regret30_pp` is the average model-implied loss from selecting the inferior isolated 30-day action at eligible decisions. `retained_pct` measures remaining participation at the final week. `n3_pct`, `n12_pct` and `n50_pct` count learners reaching that many eligible assignments. Columns starting with `seen` distinguish returned attempts and calendar checkpoints. `early_all_pct` and `game_all_pct` include latent outcomes normally unavailable to the coach. `joint_pct` counts observed early passes per eligible decision. `recommend_pct` applies only to the guarded rule.

[power.csv](power.csv) gives exact probabilities for the ideal single look and conservative two-look procedures. The ideal single-look columns always assume complete measurement. The return-rate column changes only the conservative calculations.

### Important limits

The model assumes every completed lesson has a positive underlying gain, a stable topic definition, correct scoring, no measurement-induced practice gains, a simplified attendance process and no unobserved external training. It tests neither the pedagogical quality of the sample chess positions nor real changes in rating. It assigns no intrinsic cost to time or privacy. Those constraints belong in real eligibility decisions. Estimated policy ordering can reverse when assumptions change. No model scores, episode counts or simulated results should be used as claims about an individual.

## Reproduction

The reference run used Python 3.12.14, NumPy 2.3.5 and chess 1.11.2. NumPy is required for the longitudinal run. The chess package is needed only for the optional card proof and its test. The policy, support rule and exact calculations use the standard library.

Run these commands from this directory in an isolated environment.

```sh
python3 -m pip install -r requirements.txt
python3 -m unittest -v
python3 cards.py
python3 power.py --output reproduced_power.csv
python3 study.py --output reproduced_study.csv
cmp power.csv reproduced_power.csv
cmp study.csv reproduced_study.csv
```

The main run requests one numerical thread. A smoke run is available with `python3 study.py --players 100 --seeds 1 --output smoke.csv`. The regression checks read the full reference CSV. Keep reduced runs separate. Different numerical libraries or platforms may produce small rounding differences.

## Research context

- [Klasnja and colleagues, 2015](https://doi.org/10.1037/hea0000305) describe repeated randomization at eligible decision times for studying interventions in context.
- [Boruvka and colleagues, 2018](https://doi.org/10.1080/01621459.2017.1305274) develop methods for assessing time-varying causal moderation. The small contextual policy here is an illustrative heuristic.
- [Soderstrom and Bjork, 2015](https://doi.org/10.1177/1745691615569000) review distinctions between observed performance and durable learning.
- [Pashler and colleagues, 2008](https://doi.org/10.1111/j.1539-6053.2009.01038.x) discuss the evidence required to justify matching teaching to a proposed learner type.

These sources motivate questions and design choices. The specific thresholds, chess fixtures and simulation assumptions are illustrative.
