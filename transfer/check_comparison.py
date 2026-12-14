"""Check public transfer aggregates. Exact regrading needs the private histories."""
from collections import Counter
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
POLICIES = ("rules", "blind", "aware")


def rows(stem):
    return [json.loads(line) for line in (ROOT / (stem + ".jsonl")).read_text().splitlines()]


def main():
    if not __debug__:
        raise ValueError("Enable assertions before checking the comparisons")
    data = json.loads((ROOT / "comparison.json").read_text())
    original, later = data["original"], data["checkpoint"]
    diagrams = rows("diagrams")
    assert len({r["n"] for r in diagrams}) == len(diagrams) == 144
    assert sum(r["actualMistake"] for r in diagrams) == 13
    for sample, expected in (
        ([r for r in diagrams if r["n"] <= 96], (49, 22, 29, 43)),
        ([r for r in diagrams if r["n"] > 96], (95, 43, 51, 79)),
    ):
        assert (len(sample), *(sum(r[k]["full"] for r in sample) for k in POLICIES)) == expected
    kept = later["cards"]["all four hold"]
    assert original["cards"]["all four hold"] == len(diagrams)
    assert kept == len(diagrams) - later["cards"]["proof uncertain"] - later["cards"]["proposal after safe move rejected"] == 135
    for version, expected in ((original, (65, 80, 122)), (later, (60, 76, 117))):
        scores = version["solvers"]
        for policy, result in zip(POLICIES, expected, strict=True):
            prefix = "all " + policy
            assert scores[prefix + " archived"] == sum(r[policy]["full"] for r in diagrams)
            lost = sum(scores.get(policy + " lost at " + stage, 0) for stage in ("repair", "proof"))
            assert scores[prefix + " archived"] + scores.get(policy + " gained", 0) - lost == scores[prefix + " replayed"] == result
        for group in ("all", "retained"):
            assert scores[group + " aware replayed"] - scores[group + " blind replayed"] == (
                scores[group + " visible alone"] - scores[group + " hidden alone"])
        before, after = Counter(), Counter()
        for change, count in version["safety"].items():
            old, new = change.split(" to ")
            before[old] += count
            after[new] += count
        assert before == Counter(r["sameRepair"] for r in diagrams)
        assert after["repair"] == (70 if version is original else 52)
    for key, source in (("stored", diagrams), ("alternative", rows("alternatives")), ("example", rows("examples"))):
        a, b = (version["captions"][key] for version in (original, later))
        assert a["total"] == b["total"] == len(source)
        assert a["immediate"] == sum(r["rulesFeedback"] != "withhold" for r in source)
        assert a["captioned"] == sum(r["feedback"]["kind"] != "withhold" for r in source)
        assert a["extra searches"] == b["extra searches"] == sum(r["extraRoots"] for r in source)
        assert b["captioned"] == a["captioned"] + b.get("added", 0) - b.get("withheld", 0)
    assert sum(row.get("reworded", 0) for row in later["captions"].values()) == 108
    assert [later["solvers"]["retained " + p + " archived"] for p in POLICIES] == [62, 74, 114]
    assert [later["solvers"]["retained " + p + " replayed"] for p in POLICIES] == [57, 71, 110]
    print("Matched the 144 archived cards and checked the arithmetic of the two grading summaries.")


if __name__ == "__main__":
    main()
