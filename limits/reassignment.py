"""Independent tabulations on aggregate records. Python 3.10+, standard library only."""
from collections import Counter
import gzip
import json
from math import comb, fsum
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parent.parent


def load(name):
    path = ROOT / name
    with (gzip.open(path, "rt") if name.endswith(".gz") else path.open()) as src:
        return json.load(src)


def probabilities():
    data = load("matching/evidence.json")
    judge = data["judges"]["SF17"]
    delta = judge["contrasts"]["brier"]
    n = len(delta)
    omitted = [(sum(delta) - v) / (n - 1) for v in delta]
    controls = judge["controls"]
    assert abs(controls["own"]["brier"] - controls["half"]["brier"] - mean(delta)) < 1e-9
    assert controls["own"]["severe"] == controls["half"]["severe"] == 34
    assert (sum(d > 0 for d in omitted), data["changed"], data["offered"]) == (8, 5, 124)
    print("Own history minus fixed half, native Brier", f"{mean(delta):+.6f}")
    print("Positive differences after omitting each account", sum(d > 0 for d in omitted), "of", n)


def sequence(games, action):
    """One slot per favorable opportunity. A miss requires a costly omission."""
    return [int(not x["chosen"][action] and x["loss"] >= .10)
            for game in games for x in game["rows"]
            if x["fresh"] and x["legal"][action] and x["direction"][action] == 1]


def shuffle(table, assignment):
    """Count every placement of equal-topic labels once by dynamic programming."""
    a, b, c = [assignment.count(j) for j in range(3)]
    observed = sum(row[j] for row, j in zip(table, assignment, strict=True))
    ways = Counter({(0, 0, 0): 1})
    for t, row in enumerate(table):
        after = Counter()
        for (i, j, score), w in ways.items():
            if i < a:
                after[i + 1, j, score + row[0]] += w
            if j < b:
                after[i, j + 1, score + row[1]] += w
            if t - i - j < c:
                after[i, j, score + row[2]] += w
        ways = after
    total = comb(len(table), a) * comb(b + c, b)
    assert total == sum(ways.values())
    expectation = sum(k * w for (_, _, k), w in ways.items()) / total
    # Every row receives the same marginal distribution over topics.
    assert expectation == sum(m * sum(r[j] for r in table)
                              for j, m in enumerate((a, b, c))) / len(table)
    tail = sum(w for (_, _, k), w in ways.items() if k >= observed) / total
    return observed, expectation, tail, total


def topics():
    data = load("delayed/evidence.json.gz")
    dev, test = data["dev"], data["test"]
    actions = range(3)  # recapture, check, nonpawn capture
    def missed_games(games, j):
        return sum(any(sequence([g], j)) for g in games)

    rates = [mean(missed_games(gs[:5], j) / 5 for gs in dev) for j in actions]
    hits = [sum(any(sequence(gs[5:10], j)) for gs in dev) for j in actions]
    assert hits == [4, 8, 10]
    default = hits.index(max(hits))
    picks, opportunities = [], []
    for gs in test:
        history = [missed_games(gs[:5], j) for j in actions]
        chosen = max(actions, key=lambda j: (history[j] + 2 * rates[j], hits[j]))
        picks.append(chosen if sum(history) else default)
        opportunities.append([sequence(gs[5:10], j) for j in actions])
    assert [picks.count(j) for j in actions] == [2, 11, 19]
    own = [r[j] for r, j in zip(opportunities, picks, strict=True)]
    fixed = [r[default] for r in opportunities]
    assert min(map(len, own + fixed)) >= 3
    print("Favorable opportunities, assigned and default", sum(map(len, own)), sum(map(len, fixed)))
    for limit, expected in [(None, (21, 23)), (1, (6, 5)), (3, (10, 8))]:
        # No opportunity means no observed miss in the window. This scores coverage.
        table = [[int(any(v[:limit])) for v in row] for row in opportunities]
        score, center, tail, count = shuffle(table, picks)
        control = sum(r[default] for r in table)
        assert (score, control) == expected
        assert count == 27095140800
        print("Opportunities", limit or "all", "assigned", score, "default", control,
              "shuffle mean", center, "fraction at least assigned", f"{tail:.5f}")


def after_error(groups):
    """Count all reallocations of the given number of misses within each account.

    For an earliest miss at i, every previous slot must be clear. If a later
    comparator exists, fix its outcome and choose the other missed slots among
    the n-i-2 remaining positions. Preserve variation in eligibility.
    """
    ways = Counter({(0, 0): 1})
    total = 1
    observed = []
    for rows in groups:
        n = len(rows)
        outcomes = [r[3] for r in rows]
        m = sum(outcomes)
        if m == 0:
            continue
        first = outcomes.index(1)
        if rows[first][4]:
            observed.append(1 - outcomes[rows[first][4][0]])
        success = failure = skip = 0
        for i in range(n - m + 1):
            targets = rows[i][4]
            if not targets:
                skip += comb(n - i - 1, m - 1)
                continue
            assert i < targets[0] < n
            success += comb(n - i - 2, m - 1)
            if m > 1:
                failure += comb(n - i - 2, m - 2)
        assert success + failure + skip == comb(n, m)
        total *= comb(n, m)
        after = Counter()
        for (hits, eligible), weight in ways.items():
            if success:
                after[hits + 1, eligible + 1] += weight * success
            if failure:
                after[hits, eligible + 1] += weight * failure
            if skip:
                after[hits, eligible] += weight * skip
        ways = after
    assert sum(ways.values()) == total and min(n for k, n in ways) > 0
    x, y = sum(observed), len(observed)
    average = fsum((w / total) * k / n for (k, n), w in ways.items())
    tail = sum(w for (k, n), w in ways.items() if k * y >= x * n) / total
    same = {k: w for (k, n), w in ways.items() if n == y}
    fixed = sum(w for k, w in same.items() if k >= x) / sum(same.values())
    print("Recovery", x, "of", y, "mean, tail, tail given same denominator",
          *(f"{p:.5f}" for p in (average, tail, fixed)))
    return x, y


def recovery():
    sample = load("retention/outcomes.json.gz")
    stable = []
    for group in sample:
        keep = [i for i, x in enumerate(group) if x[2] == x[3]]
        reduced = {i: j for j, i in enumerate(keep)}
        stable.append([group[i][:4] + [[reduced[t] for t in group[i][4] if t in reduced]]
                       for i in keep])
    assert after_error(sample) == (72, 81)
    assert after_error(stable) == (60, 65)


if __name__ == "__main__":
    probabilities()
    topics()
    recovery()
