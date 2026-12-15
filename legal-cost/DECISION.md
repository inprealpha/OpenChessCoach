# Gate for a change to the example

A follow-up decision rule, set after generating the blind cards and checking the shape of the first two card records, before aggregating scores or receiving reader results. It concerns the displayed example for a check, never which moves are accepted.

Prefer a zero-search rule based on the board. Of the rules in [the comparison](PROTOCOL.md), only the one preferring captures and then the least valuable mover changes the current rule without depending on a later move or another model. It should reduce the number of bad examples on boards with more than one witness by at least one third in **both** account blocks at 65,536 nodes, with at least three preventions per new bad example in each. Require improvement in the same direction at 16,384 nodes, fewer or equal avoidable falls from −50 or better to −200 or worse in each block, and at least as many wins as losses for both questions in the [blind exercise](WORKSHEET.md) by item majority. These are practical development criteria, not statistical tests.

Even if it passes, inspect concrete reversals. Verify that a free switch preserves promotion choices, the attempted move, acceptance of other legal replies, bank text and a replay of the actual game. Run another sample before recommending a change. Never call an example the best move on the strength of this rule.
