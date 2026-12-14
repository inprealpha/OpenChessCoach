# Can a table remember as well as a neural forecast?

This exploratory check follows inspection of the January–February 2014 results. January board counts performed better than the fixed-rating model on February moves in the full population. The personalized comparisons used only the neural model as their starting point. Test whether a table also suffices there, and what happens when a player has several old answers. No new test sample is claimed.

Use the same matched first eligible February White visits with a prior January answer by another route. The main comparison is log loss of a simple board table plus that answer versus the fixed Maia actual-history forecast plus that answer. Reuse the single 2013 mixture weight w without changing it or fitting anything to the 2014 outcomes. For the board forecast add 0.1 count per legal move and remove every earlier White answer from that player at this board before mixing. Include ordinary full January counts as a reference.

For each of those two starting forecasts p, compare the following updates.

* Keep p unchanged.
* If available, mix p with the latest answer from another route, with weight w on the earlier answer.
* Use the latest answer on the board by any route instead.
* Put the same total weight w on the player's own January answer distribution at this board, using all observed routes.
* Treat all n of those answers as counts and add them to u pseudo-observations distributed as p. Set u to (1−w)/w so a single answer has exactly the old mixture weight. This is a fixed benchmark, independent of how correlated the answers really are.

Also report the direct agreement of copying the latest answer, copying the latest different-route answer, and guessing the most common old move. Use lexical SAN to break ties for the most common move. Compare the single-observation subset. Then assess the broader population of first February visits per White and board over all 378 positions, whether or not a previous answer exists. Leave the starting distribution unchanged for missing history. Split by no prior answers, one prior answer and two or more. The matched sample can include later visits and is different from that population.

Use the existing paired intervals, first-choice agreement, calibration gaps and multiclass Brier scores. Check risk under the deeper 1,200,000-node screen on the same records. Score all variants and keep the complete comparisons. The results describe an early opening collection with substantial repeat play. No learner was given any instruction.
