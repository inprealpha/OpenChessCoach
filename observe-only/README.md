# What should the coach do next time?

**Recommendation.** Start every task with an unaided attempt. Let the player choose how much help to request. Remember the sequence of cues that preceded a correct explanation, and try removing one with the player's agreement. Check whether the skill survives on new boards. Keep a simple fixed cue sequence as the benchmark.

These are executable design experiments. All learner results are synthetic. Only the chess lines are facts about play. No account data, human outcomes, models, network calls or engine evaluations are involved.

## One lesson with a controlled change

Replay 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6 in a finished-game review or practice session. Ask “What would you play as White?” Wait for a move.

* On request, give a broad cue. “Which checks can you play?”
* If still stuck, narrow it. “Imagine the queen on f7. Could the king take it?”
* If needed, demonstrate 4.Qxf7#. The bishop on c4 guards f7 through d5 and e6. Now replace 3.Bc4 with 3.Be2 and ask the player to show Black's answer to 4.Qxf7+.

The rules check finds exactly one mate in the first position. The second has no mate in one, and 4...Kxf7 is the only legal reply to that check. With the bishop on c4, 20 of 28 legal Black moves at move three allow immediate mate. Several moves prevent it, including 3...g6. This finding alone gives no ranking of those moves. The script enumerates the legal replies on both boards.

The first task can reveal a difficulty finding checks. The second can reveal a difficulty testing a king capture. A player who spots both after the fact may still overlook the opponent's reply during play. To check that possibility later, ask for a move from Black's side in an ordinary practice position without naming the threat.

## A tiny local policy

The phone runs the rules, displays a prepared question instantly when available and scores a concrete move or line. The paired home computer can prepare additional positions while idle. Have it prove each short tactical claim and save the legal answer set, a teaching line, a contrasting case and the family of related positions. A deeper engine analysis can veto a misleading lesson. A human move predictor can suggest plausible distractions. A language model can rewrite checked text offline. None is needed on the answer path. A cache miss gets a plain rules-based review or waits for verification. This prototype implements the rules check and policy only.

Per skill, keep two counters capped at two and one flag, scoped to the player and context. Store the current practice window, a short list of used family identifiers and any explicit preferences separately. A possible deployment would expire the counters and family history after 30 days, rotate to a disjoint practice bank each window and allow a local reset. Keep the responses on the phone. Transfer only requested practice positions over an authenticated pairing, with no names, chat log or full game history. A position itself may identify a game. A prebuilt practice bank avoids sending personal positions.

1. After two separate occasions where a broad cue failed and a focused cue preceded a correct line, offer the focused cue on the next request for help. The player can always choose a lighter hint or a full explanation. A skip carries no evidence. The earlier prompt may have prepared the later success.
2. After a direct focused cue, return to the broad default. If the direct cue fails and a solution has to be shown, suspend the shortcut for this window. A correct unaided test also clears the shortcut. Never count a prompted answer as independent.
3. Two to seven days later, mix unrelated positions into practice. Include a new real threat and a new safe lookalike in unpredictable order. Keep their relationship hidden. Require the mating move on one and a legal defensive reply to the candidate check on the other. Lock both first attempts before any feedback. A repeated board, sibling, hint, skip or missing result leaves this test unscored. A judge must supply these eligibility checks to the policy. Use two successful tests on different days to space out practice. A valid miss reopens it. These timing choices are hypotheses.

This measures the narrow ability to distinguish two outcomes under questioning. Track spontaneous decisions separately using all eligible practice positions, including safe ones. A rote “always a threat” answer cannot pass both members. A single correct decision can still be lucky. Saved hints, speed, liking the coach and winning a game give different information.

## Can the shortcut backfire?

Run `python3 cue.py` with Python 3.10 or newer. It checks state transitions and compares a broad cue followed by focus against the shortcut. Each synthetic trace has 12 requests for help. The simulated player accepts every offer.

| What the learner needs | Fixed prompts | Adaptive prompts | Extra cost of adapting |
|---|---:|---:|---|
| Broad cue suffices | 12 | 12 | None |
| Focus alone works | 24 | 20 | None |
| Broad suffices every third time | 20 | 20 | Four overly specific hints |
| Both cues in order | 24 | 23 | One solution shown prematurely |

This is why the shortcut is an offer. The model has no evidence of lasting learning from fewer prompts.

## How much evidence supports a teaching preference?

Run `python3 compare.py`. It exactly enumerates synthetic outcomes using only the Python standard library. A is a short demonstration before asking the player to explain. B asks the player to predict first, then shows the same material. Match time, skill, difficulty and delay. In each comparison randomly assign one lesson of each kind to distinct position families. Test each lesson before the next exposure to that skill. Compare eight such pairs once, then use the chosen method for eight further lessons. A fixed coach uses A for all 24. Each delayed pass requires both checks described above.

Assume independent stable outcomes, perfect matching, no spillover and complete follow-up unless varied. True delayed pass probability is 55% under A and either 70%, 55% or 40% under B. A pair counts toward the comparison when exactly one passes. Simple majority keeps A on ties. A second rule requires a one-sided exact paired sign test at 5% on the prespecified look. For a proxy stress test, same-session completion is 65% under A and 90% under B in all scenarios.

| Probability of choosing B | B helps | Equal | B hurts | B hurts and 75% of B failures are missing |
|---|---:|---:|---:|---:|
| Immediate completion majority | 83.00% | 83.00% | 83.00% | 83.00% |
| Observed delayed majority | 64.62% | 40.13% | 19.41% | 57.46% |
| Paired sign test | 3.36% | 0.87% | 0.15% | 0.48% |

When half of each method's results independently go missing, only a quarter of pairs are complete in expectation. The sign test chooses genuinely helpful B about 0.01% of the time. The script also evaluates the least favorable possible completion of missing results as a sensitivity check, without recording missing tests as failures. If the true effect reverses after calibration, the old winner can harm future lessons even when total performance still looks good.

**Prior sensitivity.** After three B-only wins and no A-only wins, the probability that B wins more than half the disagreements is 93.75% under Beta(1,1), 82.81% under Beta(4,4) and 63.67% under Beta(2,4). This quantity says little about how often disagreements occur. A 90% threshold reverses the decision solely on the choice of prior.

**Opportunity cost.** In an equal mix of stable learners helped and hurt by B, delayed majority adds 0.271 expected passes per person across 24 lessons over the better common fixed method. The sign test adds 0.019. If the fraction helped changes to 40% or 60%, delayed majority loses 0.070 or 0.108 passes respectively against the better common method. That comparator assumes the population winner is known. No time penalty for experiments is included.

**What would change the recommendation?** Compare the adaptive offer against the same fixed sequence in a prospective, consented learner-level randomized evaluation. Keep the tested boards and time budget comparable. Predefine a useful improvement in independent delayed performance, report attrition by arm and examine sensitivity to missing outcomes. Check that the benefit persists on later unannounced practice decisions and that overhelp and abandonment do not climb. Failing those checks, retain the fixed sequence and explicit controls. The arithmetic cannot establish a personal teaching preference or a causal effect in a human learner.

## Reproduce the chess check

Use Node.js with `chessops` 0.15.1 resolvable by the script. To install the dependency in a disposable copy, run `npm install --no-save --no-package-lock chessops@0.15.1`. Run `node check_chess.mjs`. It validates each move from the initial position and prints FENs, all immediate mates, replies to each queen capture and all third moves that permit immediate mate. The dependency is external to this folder. No data is written by any of the three scripts.

[Test a randomized offer](../fair-tutor/README.md) · [Other studies and checks](../field-checks/README.md)
