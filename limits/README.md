# What would count as better coaching?

**Offer the exercise as practice. Hold claims about lasting improvement for a learner comparison.** A useful first session can end with “You found the reply that wins the bishop.” None of these archival studies assigned a lesson to a player.

| Decision | Evidence to use | Limit |
|---|---|---|
| Can we deliver it? | The [prepared examples](../instant-answer/README.md) cover 3,460 legal proofs across four boards. | Timing and agreement with the grader apply to that build and those exercises. |
| Is this question relevant? | Start with a decision from the player’s game. Ask what they intended. A [human move forecast](../selection/README.md) can suggest a plausible alternative. | Only 13 of 144 [counterplay cards](../transfer/README.md) used a dangerous branch that the player actually played. Label hypothetical dangers. |
| Is the explanation supported? | Check the actual branch and accept valid alternatives. Two [Coach versions](../coach/README.md) each resolved 13 of 16 authored questions by model vote. | A judge’s preference cannot establish comprehension. |
| Did the lesson help? | Compare first decisions on unseen positions after a delay, against equal-time ordinary review. | A correct retry, a remembered game and a later unpunished error answer different questions. |

## How much calculation does a pass require?

On 144 boards, two scripts saw the same opponent setup with one proposal at a time. Neither played it out. Full credit required rejecting the costly proposal, supplying the exact archived punishment and keeping the sound replacement. Other valid replies could raise these scores.

| Rule | Reject costly | Keep sound | Both with exact reply |
|---|---:|---:|---:|
| Keep a move if it takes the last mover or moves a piece that mover attacks | 135/144 | 93/144 | 83/144 |
| Estimate material on the last mover’s current attack map | 127/144 | 134/144 | **115/144** |

The first rule names the most valuable target already attacked. The second updates target squares and subtracts the attacker’s value if a defender was already present. It ignores newly opened lines, other attackers and the proposal’s material gain. Spotting a direct threat is a genuine skill. This score gives little evidence about calculating a changed position.

**Include boards where that distinction matters.** After …Qa5, Na4 uncovers …Qxd2 while h3 keeps the knight blocking the diagonal. In [case 94](../transfer/feedback.md#cases-worth-testing), …c4 and …cxd4 both allow Qxd8+, but only the latter takes a rook first. On 25 boards the second rule gives both proposals the same verdict. The [post-move material check](../transfer/solver.mjs) gets both decisions and the exact reply on 24. These controls were selected after inspection. The generator favors that check. Freeze the rules and include fresh examples of both kinds in a test.

On the [delayed demonstration](../delayed/CHAPTER.md), 2 of 3 legal moves avoid immediate mate on one board and 25 of 37 on the other. Independent uniform choices pass both **45%** of the time. Taking the highest-value victim passes both without looking for mate. Check difficulty before reserving such pairs.

## Does the history need to belong to this player?

Using [eight games of history](../matching/README.md) to weight moves omitted from the engine list changed 5 of 124 offers compared with a fixed weight of ½. Both found 34 severe errors under Stockfish 17.1. The difference in mean squared forecast loss was −0.000076. Omitting one account at a time reversed its sign in 8 of 32 checks.

A separate [five-game rule](../delayed/SPEC.md) assigned 2 recapture topics, 11 checks and 19 nonpawn captures. Keep this topic mix and count all 27,095,140,800 ways to assign it to the same 32 accounts. The outcome is an account with at least one costly omission in games 6–10.

| Opportunities counted | Personal | Default nonpawn capture | Mean after reassignment | Reassignments reaching personal count |
|---|---:|---:|---:|---:|
| Whole window | 21 | 23 | 22.53 | 86.6% |
| First three | 10 | 8 | 9.72 | 54.9% |

The personal rule had 406 opportunities and the default had 463. All accounts had at least three under both. A reassigned topic with no opportunity contributes no observed miss. The first-three check is exploratory. These are descriptive comparisons. The data give little reason to diagnose an individual weakness from this ranking.

## What would change the decision?

Randomize consenting learners before practice. Give both arms the same time and source decisions. Reserve unrelated games and puzzle families in advance. At days 7–10, collect an unhinted move before naming any threat. Use separate positions for prompted judgments, randomly showing one version per learner. Balance cases where the plan works and fails. Freeze grading, accept verified alternatives and record uncertain answers. Compare mean first-move scores by assigned group, weighting learners equally. Report both directions and show the range if each missing result could be a pass or a failure. Measure subsequent game opportunities and errors separately.

A high recovery rate needs context. In the [historical replay](../retention/methods.md), 72 of 81 accounts avoided another severe error on the next eligible board. Exact within-account shuffling averages 81.78% recovery. About 3.91% of shuffles reach the observed rate. Among shuffles with 81 eligible accounts, 5.85% do. Requiring depth agreement gives 60/65 and an unconditional upper tail of 6.04%. Shuffling assumes errors can move freely between positions of differing difficulty. No treatment effect can be inferred.

## Verify locally

Run with Python 3.10 or later. Only the second check needs `chess==1.11.2`.

```sh
python3 -B reassignment.py
python3 -B choices.py
```

[Reassignment](reassignment.py) counts topic allocations and possible first-miss locations exactly. [Choices](choices.py) replays legal continuations and checks the stored post-move alarms. Both reuse [shared evidence](../PROVENANCE.md) and archived engine labels. No new engine searches or player sessions were run.
