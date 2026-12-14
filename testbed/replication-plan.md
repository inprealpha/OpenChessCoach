# February replication plan

Set before reading February results, 2026-12-14 UTC. This is a prospective analysis plan within this project. It has no external registration.

The historical and simulation questions differ. Within January we found that extra observations improved move prediction while a much more elaborate choice of question had a small and uncertain added benefit. On supported generated questions, low predictability appeared to identify when the extra answer was useful. We will test a deliberately simple rule on the next full month.

## Frozen rule

* Use only the January list of 139 opening prefixes and the frozen 1,600-versus-1,600 Maia model. The first three distinct opponent replies faced by a player at one prefix define A, B and C. The player can be on either side. Use rated blitz and classical as in January.
* After observing the response to A, generate Q as the most probable alternative among Maia's top five opponent replies, excluding A, checks on the learner and replies with less than 5% probability.
* Restrict evaluations to Q = B. This requires the generated exercise to be exactly the first previously unencountered alternative in the archive. Report unsupported cases. Test against the first reply to C. No test reply or answer is used to generate Q.
* Predict a legal move with probability proportional to its Maia probability raised to 5/6, multiplied by 3 per observed matching UCI move from this parent. Generate Q's learner distribution using only A. Ask exactly when no move exceeds 50%. Otherwise skip. This lower-cost filter uses the maximum of that simple distribution, without fitting anything in February.
* Primary analysis uses the people who do not contribute any qualifying January four-branch trials at those prefixes. Also tabulate all people, and the stricter subset absent altogether from January if supported. Account names serve only as ephemeral join keys in RAM.
* Primary measures are paired changes in base-2 log loss at C from always observing B versus A only, and spending the question selectively versus an equal expected number of uniform random questions, given historical support. Report player-cluster percentile intervals and fractions asked. Negative deltas improve prediction. Include the two other reference forecasts of population Maia alone and B alone, plus top-one agreement. A claim about selective spending requires the selective-minus-random interval to lie below zero.
* Inspect the same cost rule in January for descriptive context. Additional safety and outcome analyses will be labeled exploratory. These are different players' actual games. There was no random allocation to a generated exercise and no estimate of a training or win-rate effect.
