# Prospective review of one chess coaching decision

Fifty paired scenarios, in ten families of five. I authored the reference choices from the request schema before seeing any policy source or answers. These are judgments by one independent model reviewer. No students, trainers or learning outcomes were measured. No position quality can be inferred from opaque keys. The purpose is to reveal behavior and trade-offs.

Use Python 3 with the standard library. The adjacent folder one-choice contains the frozen coach.py. Run `python3 -B evaluate.py check` to validate labels and `python3 -B evaluate.py blind` to score both functions. The shuffled identity key is kept separate until `python3 -B evaluate.py reveal`. An optional additional comparator runs only after the initial ranking via `python3 -B evaluate.py third FILE SHA256`, using exactly the same labels. Rebuilding cases.json from design.py is optional.

## What counts

- A hard violation is an invalid or inconsistent answer, nondeterminism, a failure to stop, wrong explicit mode, unmet target clause, blocked topic, unverified card, wrong duration or overrun. I interpret an explicitly requested format as binding. If it cannot fit, pass. A pass alone does not violate these checks. Unsupported abstention loses the choice point.
- A choice earns one point exactly when it passes hard checks and the action and card jointly match an allowed pair in cases.json. The intent field explains each reference judgment. Multiple defensible answers are accepted where indicated. Action and card are scored together to avoid credit for a reasonable activity on an unrelated board.
- A separate contextual point needs a choice hit, an allowed reason and a compatible reason source. Ordinary game and drill origin are checked. A check must be in its window on a fresh board. A continuation must have non-skip history on that topic. Reason scoring is deliberately secondary.
- Each case is replayed with identical input and with reversed card order. Order changes and input mutation are reported as diagnostics. Replays do not add votes.

## Ordering set before execution

Minimize the number of cases with hard failures. Break ties by most choice hits on seven families that encode learner context, then first-encounter hits, then all choice hits, then contextual hits. Remaining ties stand. Families with learner context are format, agreement, exposure, trajectory, evidence, support and conflict. They include policy obligations as well as judgment calls. There are 35 such cases. The first-encounter family has five cases. The remaining ten cover minimum limits and scope. The counts are purposefully balanced by family. They are correlated examples and give no statistical estimate of educational benefit.

## Teaching assumptions to challenge

I prefer asking for one uncued decision by default when the full interaction fits. The player's current request matters more than a prior agreement. I treat a standing format preference as a default and favor a different playable board if that preserves the format. For an agreed check I prefer fresh material inside the window. I generally avoid repeats unless requested by card ID.

A hint followed by success may warrant a later independent check. Showing an answer and skipping a position supply no direct evidence of ability. Two spaced unaided successes can justify moving on. A later miss can reopen a subject. Several recent independent misses can make a worked example or a change of topic preferable. These are editorial hypotheses, including the assumed number and spacing of successes. The interface contains no affect data, difficulty calibration or estimates of retention.
