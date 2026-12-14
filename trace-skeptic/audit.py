"""Independent model of the scheduling examples. Python 3.9+, standard library only."""
import itertools
import json
from pathlib import Path
import sys

# One letter per position in the 72-board exercise bank, in source order.
# Uppercase means the first recapture allows mate. Only the topic affects selection.
BANK = "lDDlDldldLdlDllLldDDDDLdddddllLdDlLLlLDLDDLDdLLldllDDllLLDLlDDDDldldDDll"
TOPICS = BANK.lower()
OPENER = 2
RUNS = 3000
MASK = (1 << 32) - 1


def four_checks():
    # Completers only. Each cue has two independent chances of success.
    counts = [0, 0, 0]
    high = low = 0
    for bits in itertools.product((0, 1), repeat=4):
        a, b = sum(bits[::2]), sum(bits[1::2])
        counts[abs(a - b)] += 1
        if a != b:
            high += max(a, b)
            low += min(a, b)
    selected = sum(counts[1:])
    assert counts == [6, 8, 2]
    return dict(tied=counts[0], gap_50_points=counts[1], gap_100_points=counts[2],
                signals=selected, histories=16, winner_observed=high / (2 * selected),
                loser_observed=low / (2 * selected), true_next_success=0.5)


def old_cue_rule(gap_days):
    """Exact enumeration for 12 completed visits, first cue A, then 11 outcomes."""
    gaps, changes = 0, 0
    for bits in itertools.product((0, 1), repeat=11):
        cue = 0
        rows = []
        flagged = changed = False
        for visit, success in enumerate(bits, start=1):
            # In this range the draft always selected the same task.
            if 2 <= gap_days <= 21:
                rows.append((visit, cue, success))
            rows = [r for r in rows if (visit - r[0]) * gap_days <= 21]
            n, hits = [0, 0], [0, 0]
            for _, previous, result in rows:
                n[previous] += 1
                hits[previous] += result
            default = 1 - cue
            cue = default
            if min(n) >= 2:
                diff = hits[0] * n[1] - hits[1] * n[0]
                if 2 * abs(diff) >= n[0] * n[1]:
                    flagged = True
                    cue = 0 if diff > 0 else 1
                    changed |= cue != default
        gaps += flagged
        changes += changed
    return dict(histories=2048, at_least_one_signal=gaps, at_least_one_departure=changes)


def uniforms(seed):
    # xorshift32. Each board consumes one draw for position and one for outcome.
    x = (seed * 0x9E3779B1) & MASK
    while True:
        x ^= (x << 13) & MASK
        x ^= x >> 17
        x ^= (x << 5) & MASK
        yield x / (1 << 32)


def target(policy, history, now):
    if not history or policy == "shuffle":
        return None
    if policy == "fixed_pairs":
        return "dl"[(len(history) // 2) % 2]
    last, then, missed = history[-1]
    eligible = 2 <= now - then <= 21
    if policy == "draft":
        if eligible:
            return last
        return next((task for task, t, miss in reversed(history)
                     if miss and 2 <= now - t <= 21), None)
    assert policy == "revised"
    just_repeated = len(history) >= 2 and history[-2][0] == last
    if eligible and missed and not just_repeated:
        return last
    return "l" if last == "d" else "d"


def play(policy, gaps, risk, seed, count=12, only_first_missed=False):
    draws = uniforms(seed)
    remaining = list(range(len(BANK)))
    history = []
    now = 0
    for i in range(count):
        now += gaps[i % len(gaps)]
        draw, outcome = next(draws), next(draws)
        goal = target(policy, history, now)
        pool = [k for k in remaining if TOPICS[k] == goal] if goal else remaining
        pool = pool or remaining
        card = OPENER if i == 0 else pool[int(draw * len(pool))]
        remaining.remove(card)
        task = TOPICS[card]
        miss = (i == 0) if only_first_missed else outcome < risk["dl".index(task)]
        history.append((task, now, miss))
    return history


def trace(history):
    return "".join(task for task, _, _ in history).upper()


def examples():
    examples = {}
    for policy in ("draft", "revised"):
        perfect = play(policy, [3], (0, 0), 1, 72)
        # One miss, then 24 fresh positions in a short sitting two days later.
        sprint = play(policy, [0, 2] + [1 / 1440] * 23, (0, 0), 1, 25, True)
        examples[policy] = dict(perfect=trace(perfect), one_miss=trace(sprint))
    assert examples["draft"]["perfect"] == "D" * 36 + "L" * 36
    assert examples["draft"]["one_miss"] == "D" * 25
    assert examples["revised"]["perfect"] == "DL" * 36
    assert examples["revised"]["one_miss"] == "D" + "DL" * 12
    return examples


def simulate(policy, gaps, risks):
    eligible_misses = same_after_miss = both_by_three = triples = any_one_only = 0
    for seed in range(1, RUNS + 1):
        history = play(policy, gaps, risks, seed)
        for (first, earlier, missed), (second, later, _) in zip(history, history[1:]):
            if missed and 2 <= later - earlier <= 21:
                eligible_misses += 1
                same_after_miss += second == first
        labels = trace(history)
        both_by_three += len(set(labels[:3])) == 2
        any_one_only += len(set(labels)) == 1
        triples += sum(a == b == c for a, b, c in zip(labels, labels[1:], labels[2:]))
    return dict(next_same=same_after_miss, eligible_misses=eligible_misses,
                rate=round(same_after_miss / eligible_misses, 5) if eligible_misses else None,
                both_by_three=both_by_three, one_topic_all_twelve=any_one_only,
                same_topic_triples=triples)


def audit():
    assert len(BANK) == 72 and BANK[OPENER] == "D"
    assert [BANK.count(x) for x in "DdLl"] == [22, 14, 14, 22]
    scenarios = {
        "three_days": ([3], (0.3, 0.3)),
        "three_days_line_harder": ([3], (0.1, 0.6)),
        "daily": ([1], (0.3, 0.3)),
        "three_per_week": ([7, 0, 0], (0.3, 0.3)),
    }
    return dict(
        first_four=four_checks(),
        twelve_visits={str(d): old_cue_rule(d) for d in (1, 2, 3, 5, 7, 8)},
        traces=examples(), runs_per_scenario=RUNS,
        simulations={name: {p: simulate(p, gaps, risks)
                            for p in ("shuffle", "fixed_pairs", "draft", "revised")}
                     for name, (gaps, risks) in scenarios.items()},
    )


if __name__ == "__main__":
    result = audit()
    if sys.argv[1:] == ["--check"]:
        expected = json.loads(Path(__file__).with_name("results.json").read_text(encoding="utf-8"))
        if expected != result:
            raise SystemExit("Results differ from the published appendix")
        print("All enumerations, traces and simulated totals match.")
    elif not sys.argv[1:]:
        print(json.dumps(result, indent=2))
    else:
        raise SystemExit("Use audit.py or audit.py --check")
