"""An optional four-visit, within-player teaching-order experiment.

No personal data, clocks or scheduling services are accessed here.
"""
from dataclasses import dataclass
from itertools import product
from math import prod
import argparse
import json
from pathlib import Path
import secrets


@dataclass(frozen=True)
class Family:
    lesson: str
    probe: str


@dataclass(frozen=True)
class Assignment:
    incumbent: Family
    challenger: Family
    lesson_order: tuple
    probe_order: tuple


def randomize(blocks, bit=None):
    """Lock all six families and six hidden probes before calling this function."""
    bank = [item for pair in blocks for item in pair]
    if len(blocks) != 3 or any(len(pair) != 2 for pair in blocks):
        raise ValueError("Three matched pairs required")
    refs = [ref for item in bank for ref in (item.lesson, item.probe)]
    if len(set(refs)) != 12:
        raise ValueError("Every source and held-out probe must be distinct")
    if bit is None:
        bit = lambda: secrets.randbits(1)
    def order():
        return ("A", "B") if bit() else ("B", "A")
    result = []
    for pair in blocks:
        k = int(bit())
        result.append(Assignment(pair[k], pair[1-k], order(), order()))
    return result


def decide(results, preference=None):
    """Input each completed week as (Find first, Show first). None is missing or assisted."""
    if preference in ("A", "B", "stop"):
        return {"action": "honor_choice", "choice": preference}
    if len(results) > 3:
        raise ValueError("At most three comparisons")
    if any(a not in (0, 1, None) or b not in (0, 1, None) for a, b in results):
        raise ValueError("Binary scores or missing only")
    if any(None in row for row in results):
        return {"action": "inconclusive"}
    wins = sum(b > a for a,b in results)
    losses = sum(a > b for a,b in results)
    if losses or wins + 3 - len(results) < 2:
        return {"action": "keep_A"}
    if len(results) == 3:
        return {"action": "try_B_for_two_lessons"}
    return {"action": "continue_pair"}


def stop_at(rows):
    for n in range(1, 4):
        action = decide(rows[:n])["action"]
        if action != "continue_pair":
            return n, action
    raise AssertionError("No terminal action")


def run():
    families = [(Family("l"+str(i), "p"+str(i)), Family("l"+str(i+1), "p"+str(i+1)))
                for i in (1,3,5)]
    schedule_count = 0
    for bits in product((0,1), repeat=9):
        stream = iter(bits)
        schedule = randomize(families, lambda: next(stream))
        for j, entry in enumerate(schedule):
            assert {entry.incumbent, entry.challenger} == set(families[j])
            assert set(entry.probe_order) == set(entry.lesson_order) == {"A","B"}
        schedule_count += 1
    all_weeks = list(product((0,1,None), repeat=2))
    tested = 0
    for rows in product(all_weeks, repeat=3):
        _, action = stop_at(rows)
        known = all(None not in row for row in rows)
        should = known and sum(b>a for a,b in rows) >= 2 and all(b>=a for a,b in rows)
        assert (action == "try_B_for_two_lessons") == should
        assert decide(rows, "stop")["action"] == "honor_choice"
        tested += 1
    rates = []
    # Scenario grid only. The probabilities below are assumptions, never user outcomes.
    for a,b in ((.5,.3),(.5,.4),(.5,.5),(.5,.6),(.5,.7),(.5,.8)):
        switch, pairs, total, majority = 0., 0., 0., 0.
        for rows in product(list(product((0,1), repeat=2)), repeat=3):
            probability = prod((a if x else 1-a)*(b if y else 1-b) for x,y in rows)
            length, result = stop_at(rows)
            switch += probability * int(result == "try_B_for_two_lessons")
            majority += probability * int(sum(y-x for x,y in rows) > 0)
            pairs += probability * length
            total += probability
        assert abs(total-1) < 1e-9
        rates.append({"A": a, "B": b, "switch_probability": round(switch,6),
                      "comparison_any_net_win":round(majority,6),
                      "mean_pairs": round(pairs,5), "mean_task_seconds": round(pairs*130,2)})
    # Exact one-sided switch probabilities under a sharp assignment-invariant null.
    # Condition on how many pairs have different fixed binary outcomes.
    null = {}
    for n in range(4):
        hits = 0
        for bits in product((0,1),repeat=n):
            outcomes = [(k,1-k) for k in bits] + [(0,0)]*(3-n)
            hits += int(stop_at(outcomes)[1] == "try_B_for_two_lessons")
        null[str(n)] = hits / 2**n
    return {"synthetic": True, "schedules":schedule_count, "possible_outcome_patterns":tested,
            "sharp_null_conditioned_on_discordant_pairs":null, "scenarios":rates}


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--out", type=Path, default=Path("lesson-results.json"))
    text = json.dumps(run(), indent=2) + "\n"
    args.parse_args().out.write_text(text)
    print(text)
