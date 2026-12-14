# Final prospective check of the count rule

Written after the exploratory January–February 2014 count comparison. March and April 2014 have not been examined in this study apart from checking archive sizes and digests. The period is held out from the design of the rule. Some accounts may recur, and any comparison to Maia still has the caveat about its training data.

Keep the exact same 378 FENs and the same archive eligibility rules. Build counts from March alone and test the first April decision per White account and board. No learner updates from April. Keep every first visit, including those with no earlier observation. Select one primary comparison and report the result even if it reverses.

For each legal move j let C(j) be its March count on the board across other White accounts. Let A(j) be the learner's own March count, combining all orders. Smooth each C(j) by adding 0.1, then normalize to give p(j). Forecast

    q(j) = (A(j) + u p(j)) / (sum A + u)

where u = 1.4071447148778613 is the count equivalent of the January-to-February 2013 mixture fit. No other parameter is fitted. The reference forecast adds 0.1 to every C(j)+A(j), then normalizes. It already includes the learner's games at their ordinary weight. If there are no personal answers the two forecasts are identical.

The primary quantity is the mean difference in log loss in bits, q minus the reference, on all eligible first visits. A negative value favors q. Use the same paired dyadic 95% interval and shared-account assumptions as before. Count the games at each stage and the number of returning accounts.

Secondary checks are the first-choice hit rate, calibration, multiclass Brier score and deeper engine screen with a fixed 20% review budget. Compare the same latest-answer, frequency and fixed Maia variants as in [the exploratory comparison](SIMPLE-CHECK.md). For the subset with previous answers, also compare first-choice accuracy against simply copying the latest and most common moves, breaking frequency ties by SAN. Separate no old answers, exactly one and two or more. Check returns with a different opponent from all the earlier answers on this board and returns where every earlier answer came by another move order. Give each White account equal total weight as a sensitivity check.

This validation concerns the next move in a narrow set of openings. Improving prediction does not imply an improvement in play or in teaching. Only the primary comparison has a designated inferential role. This plan was fixed locally, without an external registration.
