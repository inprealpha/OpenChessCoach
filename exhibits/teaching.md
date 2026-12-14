# 5 · Should the coach change how it teaches?

[Contents](README.md) · [Technical notes](methods.md)

**Honor a request immediately. Treat a proposed shortcut as an offer.** A player can ask to see one example before trying another. Working out whether that order improves independent performance requires separate evidence. All results in this chapter come from synthetic scenarios.

## A small choice about hints

In an opening position White has **Qxf7#**. The first cue asks “Which checks can you play?” The next asks “If your queen went to f7, could the king take it?” If two attempts needed both cues, the coach can offer the focused cue first on the next request. A failure suspends the shortcut. An unaided success clears it.

The [cue test](evidence/observe-only/cue.py) gives each script twelve requests for help. A script that needs the focused cue every time receives 20 prompts under the shortcut and 24 under the fixed order. When the broad cue works every third time, both use 20 prompts and the shortcut gives four excessive hints. A script needing both cues in sequence gets the solution prematurely once. Prompt count alone misses both costs.

## Why an early success can mislead

In one [exact comparison](evidence/observe-only/compare.py), A shows a demonstration first and B asks for a prediction first. Each supplies the same content and time. Eight paired lessons compare them. A tie keeps A. The delayed test requires a new danger and a safe lookalike. Assume independent stable performances, equal difficulty and complete follow-up except in the last row.

| Assumed delayed pass rate for A and B | Chance immediate majority chooses B | Chance delayed majority chooses B | Chance a one-sided 5% paired sign test chooses B |
|---|---|---|---|
| 55% and 70% | 83.00% | 64.62% | 3.36% |
| 55% and 55% | 83.00% | 40.13% | 0.87% |
| 55% and 40% | 83.00% | 19.41% | 0.15% |
| 55% and 40%, with three quarters of B failures missing | 83.00% | 57.46% | 0.48% |

Immediate completion was set to 65% for A and 90% for B in every row. Even a delayed comparison can choose a harmful order more than half the time if enough failures disappear.

Here is the same problem with equal response rates. Out of 100 offers for each order, suppose Find first has 37 passes, 35 failures and 28 unknowns. Show first has 42 passes, 30 failures and 28 unknowns. Allowing every missing result to go either way puts the Show advantage anywhere from **−23 to +33 points**. If 80% of missing Find outcomes and 20% of missing Show outcomes would pass, the difference is −11.8 points. Swap these probabilities and it becomes +21.8. Both stories fit the observed records.

## A longer stress test

A separate [simulation](evidence/teaching-policy/study.py) copied the same initial learners and outside random events across 13 policies in 11 hypothetical worlds. Each world used eight seeds, 4,000 simulated learners per seed and 104 weeks. Memory decayed, learners missed visits and some left. The table shows average changes from random rotation in simulated skill points over five topics, all weeks and everyone who started. The numbers have no conversion to chess ratings.

| Condition | Show after a failed pretest | Learn from returned early tests | Learn from returned four-week tests | Small adjustments by pretest |
|---|---|---|---|---|
| Strong, stable personal differences | −0.25 | +1.99 | +1.16 | +0.54 |
| The individual effect changes sign | −0.21 | −0.21 | −0.31 | +0.30 |
| Return depends on success and order | −0.43 | −1.90 | −2.01 | −0.37 |
| Early and durable benefits conflict | −0.59 | −1.31 | +0.58 | −0.30 |
| A failed pretest favors showing | +5.87 | +0.10 | +0.01 | +0.60 |
| A failed pretest favors finding | −8.08 | +0.10 | +0.04 | +0.62 |

In these worlds waiting longer helped with conflicting horizons and hurt under selective return. The largest reported simulation standard error for the displayed differences was below 0.03 points. This quantifies sampling within the hypothetical model. The assumptions themselves remain unvalidated. [All 143 rows](evidence/teaching-policy/study.csv) include the controls and the sparse-visit case.

## What one player can establish

A separate [power calculation](evidence/teaching-policy/power.csv) assigns one acceptable order at random per eligible visit. With full follow-up and a stable ten-point benefit, the favorable sign probability is 55%. A sign for Show means a Show pass or a Find failure. The chance of choosing the correct order by a single two-sided 5% sign test is 0% after three offers, 4.21% after twelve and 7.65% after fifty. A deliberately conservative two-look rule requires 12 favorable signs out of 12 or 37 out of 50, with missing results counting toward neither side. Its chance of choosing correctly by fifty is 0.52% in that scenario. These figures belong to the stated tests. They are a poor reason to make players wait for a preferred format.

## A test worth running with consent

1. Compare a specific intervention with equal-time ordinary review on the same source decisions. Assign learners before practice and keep their assigned groups in the analysis. Record actual help, switches, corrections and withdrawals.
2. Reserve fresh games and puzzle families before assignment. Exclude previous exposures, transpositions, mirrored boards and sibling edits. Prepare sound plans and dangerous plans. Give credit for verified alternatives. Leave unclear answers ungraded.
3. At a prespecified delay, for example days 7–10, ask “What would you play?” Hide the topic. Collect first moves before hints or corrections. On separate boards, ask for a reply when a player rejects a plan. Report keeping sound plans and rejecting dangerous ones separately.
4. Report all assigned learners, returns, missing outcomes, the range of results compatible with missing tests and actual time spent. A requested answer ends the unaided attempt and can start ordinary practice immediately.
5. For finished games supplied later, count eligible positions before seeing the move. Report opportunities per game and errors per opportunity, with no-opportunity games visible. Keep these separate from prompted performance.

The interval and scoring rules are proposals. No result here establishes a durable instructional advantage for either order.

[Sources and methods](methods.md)
