# Audit design

Generate once on test after freezing the rule code, edge fixtures and analysis on development.
Use every picked key moment for the recorded side in each game. Keep repeated positions
and games with zero moments in game denominators. Test players must not overlap development.
Use the top candidate and top reply from the next graded position when available, falling
back to the played candidate continuation only if necessary. No engine runs.

Report rates for all moments, direct contrast only, direct plus saved-line observations,
all captions including geometric observations, and abstentions. Split by grade and band.
Compare coverage with (a) bare move restatement, (b) top reply lookup, (c) a check, capture
or promotion at either head, (d) the existing moveFacts tactical tags for either move.
Count patterns common to both moves, extra occupied squares in prose, true line lengths
in characters, and a 15px Open Sans word-wrapping approximation. Independently replay
every output and its branch predicates with python-chess, including the text bindings.
These are coverage and mechanical checks. They establish neither human relevance nor
learning effects, and cannot validate the quality of the engine evaluations.

Retain all failures. Do not change rule thresholds, templates or tests after seeing test results.
