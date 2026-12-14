"""Solve the six invented reply patterns with exact probabilities and audit the saved trees."""
from collections import Counter
from fractions import Fraction
from functools import cache
from itertools import combinations, product
import json
from pathlib import Path


def require(test, label):
    if not test:
        raise ValueError(label)


def check_condition(patterns, cases, row):
    guesses = list(patterns)
    types = tuple(sorted(set(cases)))
    prior = [5 if row["prior"] == "50% on legalRule" and name == "legalRule" else 1
             for name in guesses]
    start = tuple(Fraction(x, sum(prior)) for x in prior)
    noise = Fraction(str(row["noise"]))

    # Weights are probabilities of a pattern AND the answers so far.
    # Their sum is the probability of reaching this point in the tree.
    @cache
    def update(weights, question, answer):
        return tuple(w * (1 - noise if (question in patterns[name]) == answer else noise)
                     for name, w in zip(guesses, weights, strict=True))

    @cache
    def fixed(questions):
        score = 0
        for answers in product((False, True), repeat=len(questions)):
            weights = start
            for q, a in zip(questions, answers, strict=True):
                weights = update(weights, q, a)
            score += max(weights)
        return score

    def branch(weights, pool, q, child):
        rest = list(pool)
        rest.remove(q)
        yes, no = (child(update(weights, q, answer), tuple(rest), answer)
                   for answer in (True, False))
        # Maximize accuracy, then prefer the lower expected number of questions.
        return yes[0] + no[0], yes[1] + no[1] - sum(weights)

    @cache
    def optimum(weights, pool, depth):
        best = max(weights), 0
        if depth and sum(weights):
            for q in set(pool):
                result = branch(weights, pool, q, lambda w, p, a: optimum(w, p, depth - 1))
                best = max(best, result)
        return best

    def saved(weights, pool, node, depth):
        if isinstance(node, str):
            return weights[guesses.index(node)], 0
        require(depth > 0, "tree uses more than three questions")
        return branch(weights, pool, node["q"],
                      lambda w, p, a: saved(w, p, node["yes" if a else "no"], depth - 1))

    table = row["table"]
    require(set(table) == {"random3", "bestFixed3", "bestFixed3AllowRepeatedTypes",
                           "adaptive3", "adaptive3AllowRepeatedTypes", "allFour"}, "policies")
    for label, policy in table.items():
        pool = cases if label.endswith("RepeatedTypes") else types
        if label == "random3":
            scores = [fixed(subset) for subset in combinations(cases, 3)]
            require(len(scores) == policy["subsets"] == 220, label)
            hit, cost = sum(scores) / len(scores), 3
        elif label.startswith("adaptive"):
            hit, negative_cost = saved(start, pool, policy["policy"], 3)
            require((hit, negative_cost) == optimum(start, pool, 3), label)
            cost = -negative_cost
        else:
            cost = 4 if label == "allFour" else 3
            action = tuple(policy["policy"])
            require(len(action) == cost and Counter(action) <= Counter(pool), label)
            hit = fixed(action)
            require(hit == max(fixed(seq) for seq in combinations(pool, cost)), label)
        for value, name in [(hit, "matchedPattern"), (cost, "questions")]:
            require(abs(value - Fraction(str(policy[name]))) <= Fraction(1, 200000), label)


def verify():
    path = Path(__file__).resolve().parents[1] / "agent-trial" / "discovery.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    cases = tuple(sorted(r["kind"] for r in data["cases"]))
    rows = data["policies"]
    conditions = set(product(("uniform", "50% on legalRule"), (0, .1, .2)))
    require(len(data["patterns"]) == 6 and len(rows) == 6, "unexpected study size")
    require({(r["prior"], r["noise"]) for r in rows} == conditions, "conditions")
    for row in rows:
        check_condition(data["patterns"], cases, row)
    print("Authored patterns   36 policy results, 12 saved decision trees, 220 three-board sets")


if __name__ == "__main__":
    verify()
