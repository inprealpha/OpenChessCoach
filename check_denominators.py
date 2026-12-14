"""Check selected denominators, overlap and paired counts from the published records.

Run python3 -B check_denominators.py with assertions enabled. This script uses the
standard library only. No source games, models, engine searches or account-level
forecast records are reconstructed. The output contains aggregate results only.
"""
from collections import Counter
from csv import DictReader
import gzip
from itertools import accumulate
import json
from math import isclose
from pathlib import Path
from statistics import mean


ROOT = Path(__file__).resolve().parent


def data(name):
    path = ROOT / name
    with (gzip.open(path, "rt", encoding="utf-8") if path.suffix == ".gz"
          else path.open(encoding="utf-8")) as src:
        return json.load(src)


def hits(share, n):
    """Round a stored rate only when a unique whole count is consistent with it."""
    value = share * n
    assert abs(value - round(value)) < 0.001
    return round(value)


def opening_samples():
    feb = data("testbed/evidence/replication.json")["independent"]
    assert (feb["total"], feb["total_people"]) == (3080, 996)
    assert (feb["n"], feb["people"], feb["asked"]) == (1182, 606, 708)
    n = feb["n"]
    first, all_answers, selective = [feb["means"][k][1] for k in ("A", "AB", "gate")]
    assert [hits(x, n) for x in (first, all_answers, selective)] == [528, 565, 562]
    uniform = first + feb["asked"] / n * (all_answers - first)
    assert isclose(selective - uniform, feb["deltas"]["gate minus random"][1][0])
    assert round(100 * uniform, 2) == 46.55
    print(f"February 2013    {n:,} of {feb['total']:,} cases supported the proposed reply.")
    print(f"                 Selective use matched {selective:.2%}, random expectation {uniform:.2%}.")

    march = data("opening-thesis/readiness.json")["45"]["mar"]["0-10000"]
    assert (march["all"]["n"], march["all"]["people"]) == (771, 477)
    parts = ("adjusted", "repeated", "other", "unseen")
    assert [(march[k]["n"], march[k]["merit"]) for k in parts] == [
        (295, 271), (56, 18), (68, 17), (352, 251)]
    for field in ("n", "merit"):
        assert sum(march[k][field] for k in parts) == march["all"][field]
    may = data("opening-thesis/coverage.json")["reports"]["may-15"]
    row = may["results"]["optional-either"]
    assert (may["allSides"], may["people"], row["n"], row["persons"]) == (1760, 1065, 436, 381)
    assert (row["changed_10"], row["habitPlayed"]) == (132, 28)
    print("March 2013       771 encounters across 477 accounts in the broader study.")
    print("May 2013         436 of 1,760 histories selected, 132 reached the changed board, 28 uses.")


def fourth_moves():
    keys = [x["fen"] for x in data("longitudinal/evidence/boards.json")]
    boards = Counter(" ".join(k.split()[:4]) for k in keys)
    assert len(set(keys)) == len(keys) == 378
    assert len(boards) == 343 and Counter(boards.values()) == {1: 311, 2: 29, 3: 3}
    assert len({" ".join(k.split()[:5]) for k in keys}) == 378
    rows = data("longitudinal/evidence/validation.json")["results"]
    totals = {}
    for label, expected in {
        "first": (87963, 12936, 37663, 43372),
        "first_revisits": (25192, 4980, 11334, 17043),
        "first_none": (62771, 12476, 26329, 26329),
        "first_one": (10599, 4094, 4538, 6405),
        "first_several": (14593, 3704, 6796, 10638),
    }.items():
        row = rows[label]
        counts = tuple(hits(row["metrics"][m]["top1"], row["n"])
                       for m in ("full_table", "table_counts"))
        assert (row["n"], row["white_accounts"], *counts) == expected
        totals[label] = counts
    assert round(rows["first"]["equal_white_bits"], 4) == -0.1280
    assert rows["first_one"]["copy"]["common"]["hits"] == 6413
    common = rows["first_revisits"]["copy"]["common"]["hits"]
    ordinary, personal = totals["first"]
    hybrid = totals["first_none"][0] + common
    assert common == 16891 and hybrid == 43220
    assert (hybrid - ordinary, personal - ordinary, personal - hybrid) == (5557, 5709, 152)
    print(f"April 2014       {len(keys)} full FENs, {len(boards)} boards without move clocks.")
    print(f"                 Ordinary {ordinary:,}, copy on returns {hybrid:,}, personal {personal:,}.")


def forecast_and_selection():
    for run, expected in {
        "frozen": ([269, 243, 40, -14], [1937, 1946], 363, 26361),
        "adjusted": ([216, 223, -4, -3], [1943, 1927], 377, 26332),
    }.items():
        record = data(f"memory-lab/results/maia-{run}.json.gz")
        groups = record["forecast"]["groups"]
        gains = []
        for field in ("novel", "novel_turn4", "novel_turn8", "novel_turn14"):
            row = groups[field]
            a, b = [hits(row["methods"][m]["decision_mean"]["top1"], row["decisions"])
                    for m in ("maia", "maia_oe")]
            gains.append(b - a)
        assert gains[0] == sum(gains[1:])
        assert groups["novel"]["accounts"] == record["exercises"]["with_three_games"] == 1200
        choices = record["exercises"]["methods"]
        flags = [hits(choices[m]["account_mean"]["error_05"], 1200 * 3) for m in ("maia", "maia_oe")]
        changed = choices["maia_oe"]["totals"]["set_changed"]
        n = groups["novel"]["decisions"]
        assert (gains, flags, changed, n) == expected
        lower, upper = choices["maia_oe"]["vs_maia"]["error_05_gain"]["ci95"]
        assert lower < 0 < upper
        print(f"2015 {run:<11} {gains[0]:+d} matches in {n:,} decisions, "
              f"{flags[1] - flags[0]:+d} flagged moves in 3,600 slots.")


def paired_interval(cells, metric):
    """Exact percentile bootstrap of paired games within each 20-game cell."""
    counts = [1]
    for c in cells:
        a = int(c[metric + "HalfOnly"])
        b = int(c[metric + "ListedOnly"])
        assert a - b == int(c[metric + "Half"]) - int(c[metric + "Listed"])
        assert 0 <= a + b <= 20
        if a + b == 0:
            continue
        # One draw has differences -1, 0, +1 with weights b, 20-a-b, a.
        # Work with integer multiplicities so no random seed is needed.
        for _ in range(20):
            new = [0] * (len(counts) + 2)
            for i, size in enumerate(counts):
                new[i] += b * size
                new[i + 1] += (20 - a - b) * size
                new[i + 2] += a * size
            counts = new
    total = sum(counts)
    return tuple(next(i for i, k in enumerate(accumulate(counts)) if k * 40 >= q * total)
                 - (len(counts) - 1) // 2 for q in (1, 39))


def clocked():
    with (ROOT / "selection/clocked/cells.csv").open(encoding="utf-8", newline="") as src:
        cells = list(DictReader(src))
    assert len(cells) == 64 and all(int(c["n"]) == 20 for c in cells)
    assert len({(r["month"], r["speed"], r["band"]) for r in cells}) == 64
    assert sum(int(c["forecasts"]) for c in cells) == 4836
    assert sum(int(c["same"]) for c in cells) == 1039
    assert sum(int(c["ample"]) for c in cells) == 1265
    for metric, expected in {
        "error": (745, 681, 85, 21, 45, 84),
        "severe": (569, 513, 80, 24, 37, 75),
        "ample": (737, 675, 83, 21, 43, 81),
    }.items():
        result = tuple(sum(int(c[metric + field]) for c in cells)
                       for field in ("Half", "Listed", "HalfOnly", "ListedOnly"))
        ci = paired_interval(cells, metric)
        assert result + ci == expected
        print(f"Clocked {metric:<8} {result[0] - result[1]:+d} per 1,280 games, "
              f"paired 95% interval {ci[0]:+d} to {ci[1]:+d}.")


def follow_up():
    histories = data("retention/outcomes.json.gz")
    counts = Counter()
    for row in histories:
        misses = [i for i, obs in enumerate(row) if obs[3]]
        if not misses:
            counts["no miss"] += 1
        elif not row[misses[0]][4]:
            counts["no later opportunity"] += 1
        else:
            later = row[misses[0]][4][0]
            counts["missed again" if row[later][3] else "clear"] += 1
    assert counts == {"no miss": 7, "no later opportunity": 12, "missed again": 9, "clear": 72}
    print("Follow-up        7 without a miss, 12 without a later board, 72 clear, 9 missed again.")
    for k, expected in ((0, (100, 16.45, 18.26)), (2, (41, 29.78, 20.26))):
        sample = [x for x in histories if sum(r[3] for r in x if r[0] <= 10) >= k]
        rates = [round(100 * mean(mean(r[3] for r in x if (r[0] <= 10) == early)
                                  for x in sample), 2) for early in (True, False)]
        assert (len(sample), *rates) == expected
        print(f"                 {len(sample)} accounts, mean miss rates {rates[0]}% then {rates[1]}%.")


def captions():
    with gzip.open(ROOT / "caption/positions.jsonl.gz", "rt", encoding="utf-8") as src:
        records = [json.loads(s) for s in src]
    groups = {}
    for split, expected in (("development", (16, 175, 732)), ("test", (32, 353, 1442))):
        rows = [x for x in records if x["split"] == split]
        accounts = {x["player"] for x in rows}
        games = {(x["player"], x["game"]) for x in rows}
        assert (len(accounts), len(games), len(rows)) == expected
        groups[split] = (accounts, [x["fen"] for x in rows])
    dev_accounts, dev = groups["development"]
    test_accounts, test = groups["test"]
    shared = set(test) & set(dev)
    assert dev_accounts.isdisjoint(test_accounts)
    assert len(shared) == 7 and sum(k in shared for k in test) == 14
    print("Captions         7 shared FENs, 14 test moments, disjoint focal accounts.")


def main():
    if not __debug__:
        raise SystemExit("Run without Python optimization to enable the checks.")
    opening_samples()
    fourth_moves()
    forecast_and_selection()
    clocked()
    follow_up()
    captions()


if __name__ == "__main__":
    main()
