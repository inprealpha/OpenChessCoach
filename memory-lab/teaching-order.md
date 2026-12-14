# Which way should the next lesson begin?

If the player prefers a format, use it. If they are curious and comfortable with both, compare two ways of teaching during ordinary practice. A stored move prediction cannot answer this question.

## One contrast the coach can act on

Suppose the player says they saw the fork but judged the recapture incorrectly. The coach could try asking them to count the exchange before revealing the answer. The other option is to show the worked line first and let them reconstruct it. Both are reasonable responses to the same report.

| Format | First 20 seconds | Next 20 seconds |
|---|---|---|
| A, Find first | Ask the player to propose the reply and count the exchange. | Show exactly the worked line and explanation prepared for this item. |
| B, Show first | Show the worked line and its material consequences. | Hide it. Ask the player to reconstruct the reply and count the exchange. |

Use the same prompt, explanation, duration and feedback for a given item whichever order it receives. Only the order changes. This illustration assumes A is the current format. The example times are a proposed budget for item work, excluding navigation and later discussion. If a player needs longer, use comparable, comfortable times or skip the comparison.

## A four-visit maximum

Before the first visit, select three matched pairs of lesson families. Each family needs one teaching example and one held-back transfer position. Match phase, approximate difficulty, required reasoning and time budget within a pair. Use different positions and avoid examples that reveal the answer to the other lesson. Fix acceptable answers before assignment and verify them legally and with analysis. If six suitable families are unavailable, keep ordinary practice.

For each pair, privately flip a fair coin to assign A or B to each family, one of each. Flip independent coins for lesson order and probe order. Save the assignments before revealing an item. Retries keep the same assignments.

| Visit | What happens | Maximum task time |
|---|---|---:|
| 1 | Two lessons | 80 seconds |
| 2 | Two delayed probes, then two new lessons if needed | 130 seconds |
| 3 | Two delayed probes, then two new lessons if needed | 130 seconds |
| 4 | Final two delayed probes | 50 seconds |

Offer the two probes at the beginning of the next weekly visit, 4–10 days later. Keep hints and evaluations hidden. Score the first unassisted move against the preverified acceptable choices. Collect both answers before giving either explanation. Give requested help without pressure. Assistance before an answer, an out-of-window probe, absence, technical failure, previously revealed answers or a withdrawal provide no score. Mark the comparison inconclusive. A format preference, discomfort or a request to stop always takes priority.

## A small, reversible decision

Count a win for B only when its delayed probe was solved and A’s was missed. Reverse that for a loss. Equal outcomes are ties.

* Stop after any loss or two ties. The challenger cannot reach the switch rule. Continue ordinary practice with A unless the player wants a change.
* Otherwise complete the three pairs. At least two wins and no losses earn **two ordinary lessons with B**. The player can change the order at any time.
* Save the observations, time gap, assistance and immediate choice. Give that recommendation an expiry. Never label the player a particular kind of learner.

This policy favors continuity. In the best-looking result, three favorable discordant pairs still arise with probability 1/8 under a sharp no-effect null with independent random assignments. For two discordant pairs the corresponding probability is 1/4. The randomization creates a fair comparison of lesson order on these eligible materials. Early stopping, carryover, unrelated practice, missingness and the small sample limit what can be inferred. Stopping preserves the fixed three-pair switch decision on every complete outcome sequence. It does not justify treating the observed truncated average as an unbiased effect estimate.

## How often would it switch?

The table is **exact scenario arithmetic** under independent binary outcomes with A’s success probability fixed at 50%, perfect attendance and no direct preference. It contains no measured learner outcomes.

| Assumed success with B | Chance of trying B next | Mean task time |
|---|---:|---:|
| 40% | 6.8% | 4 min 12 s |
| 50% | 10.9% | 4 min 28 s |
| 60% | 16.2% | 4 min 45 s |
| 70% | 22.7% | 5 min 02 s |

Even a helpful method can be missed. A less conservative rule that always finishes three pairs and switches on any net win would catch the 70% method 54.4% of the time. It would also switch to the worse 40% method 25.4% of the time. The proposed rule favors fewer disruptive changes. It makes sense only as a small change inside practice that the player already values. A product-wide claim about learning would need a larger randomized study and an independent later assessment.

[Executable randomizer and decision rule](bench/lesson_trial.py) · [All 512 schedules, 729 possible binary-or-missing outcome sequences and scenario checks](results/lesson-results.json)

## Protect a reserved comparison

An [executable host test](bench/blind.py) uses four verified public mate-in-one positions to exercise the storage protocol. Two act as probes and two as known material. This fixture tests handling of the questions. It does not establish that the two probes have equal difficulty or supply the six lesson families required above.

The host reserves the pair, stores the assignment and issues a separate grant for assessment. A paired phone receives only the board, a neutral task and a random one-use identifier. Neither lesson labels nor historical reports occupy that route. The ordinary recommendation path excludes reserved boards. If a user explicitly wants to review one, honor the request and close the comparison as unscored first.

[Sixteen combinations](results/blind-results.json) covered both assignment orders, both probe orders and both binary outcomes for each probe. A reopened session kept its assignment. A different move could not overwrite the first attempt. The phone could see the two worked answers only after both replies, except when the player asked for help and the host abandoned scoring. The public prompt fields were independent of assignment and previous success after removing the random identifier. Assistance, expiry and a separate disclosure each withdrew the comparison from scoring.

For these boards the duplicate filter checks placement after normalizing the mover and left–right reflection. It also excludes duplicates with different move counters. The demonstration omits boards with castling rights or legal en passant. Its conservative equivalence is useful for excluding cases from an assessment. Grading still uses the actual board. Related positions, externally seen puzzles, side channels, compromised devices and missed disclosures can all compromise blindness.
