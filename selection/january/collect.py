"""Recompute game scores, validate all packets and export aggregate counts only."""

import gzip
import json
from argparse import ArgumentParser
from hashlib import sha256
from math import exp, isfinite
from pathlib import Path

BASE = Path(__file__).resolve().parent
METHODS = ("uniform", "share", "listed", "weighted", "all", "matched", "flatListed", "flatWeighted")
PAIRS = (
    ("weighted", "listed"),
    ("matched", "listed"),
    ("weighted", "matched"),
    ("weighted", "all"),
    ("all", "listed"),
    ("listed", "share"),
    ("listed", "uniform"),
    ("flatWeighted", "flatListed"),
    ("weighted", "flatWeighted"),
    ("listed", "flatListed"),
)
WEIGHT = 484 / 889


def fingerprint():
    frozen = BASE / "frozen"
    locked = {
        line.split("  ")[1]: line.split("  ")[0]
        for line in (frozen / "LOCK.sha256").read_text().splitlines()
    }
    files = ["worker.mjs", "native.mjs", "queue.mjs", "PROTOCOL.md", "run.sh"]
    for name in [*files, "sample.py"]:
        assert sha256((frozen / name).read_bytes()).hexdigest() == locked[name]
    pin = dict(
        input=locked["input.json"],
        code={name: locked[name] for name in files},
        repo="992c0481cd344c590e56a1692b4985f7225dc946",
        maia="10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9",
        engine="38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6",
    )
    stamp = sha256(json.dumps(pin, separators=(",", ":")).encode()).hexdigest()
    return pin, stamp


def files_to_rows(paths):
    pin, stamp = fingerprint()
    rows = {}
    parts = set()
    versions = set()
    for path in paths:
        with gzip.open(path, "rt", encoding="utf8") as stream:
            obj = json.load(stream)
        if obj["kind"] != "january" or obj["pin"] != pin or obj["stamp"] != stamp:
            raise ValueError("Wrong input, execution stamp, model or evaluator")
        total, part = obj["total"], obj["part"]
        assert len(paths) == total and 1 <= part <= total and part not in parts
        parts.add(part)
        versions.add(obj["node"])
        expected = list(range(part - 1, 768, total))
        assert [g["index"] for g in obj["records"]] == expected
        for g in obj["records"]:
            i = g["index"]
            assert g["band"] == (0, 3, 1, 2)[i // 192]
            assert i not in rows and g["stamp"] == stamp
            rows[i] = g
    assert set(rows) == set(range(768))
    return [rows[i] for i in range(768)], dict(stamp=stamp, node=sorted(versions), parts=len(parts))


def cp(score):
    if "cp" in score:
        return score["cp"]
    m = score["mate"]
    return (21 - min(10, abs(m))) * 100 * (1 if m > 0 else -1)


def chance(v):
    return 1 / (1 + exp(-0.00368208 * max(-1000, min(1000, v))))


def check_label(obs):
    before, after = cp(obs["best"]), cp(obs["played"])
    loss = max(0, chance(before) - chance(after))
    if obs["top"] or obs["givesMate"]:
        grade, loss = "Best", 0
    elif loss >= 0.15:
        grade = "Blunder"
    elif loss >= 0.1 or (before - after >= 300 and obs["played"].get("mate", 0) <= 0):
        grade = "Mistake"
    elif loss >= 0.05:
        grade = "Inaccuracy"
    else:
        grade = "Good"
    assert grade == obs["grade"] and abs(loss - obs["loss"]) < 1e-10
    return (grade not in ("Best", "Good"), grade in ("Mistake", "Blunder"), loss, not obs["seen"])


def validate(g):
    n, offers, picks = g["n"], g["offers"], g["picks"]
    assert 0 <= n <= g["roots"] <= 76
    assert len(offers) == min(4, n)
    assert set(picks) == set(METHODS)
    assert all((v is None if not n else 9 <= v <= 160) for v in picks.values())
    assert len({e["ply"] for e in offers}) == len(offers)
    assert offers == sorted(offers, key=lambda x: (x["good"] / x["legal"], x["ply"]))
    for entry in offers:
        assert 1 <= entry["good"] <= min(5, entry["legal"])
        for mode in ("rated", "flat"):
            listed = entry[mode]["listed"]
            unlisted = entry[mode]["missing"]
            assert (
                isfinite(listed)
                and isfinite(unlisted)
                and listed >= 0
                and unlisted >= -1e-10
                and listed + unlisted <= 1 + 1e-10
            )
            if not entry["hasError"] or n == 1:
                assert listed == 0
            if n == 1:
                assert unlisted == 0
    if offers:

        def choose(mode, coef, skip=False):
            def score(o):
                if skip and not o["hasError"]:
                    return 0
                f = o[mode]
                return max(0, f["listed"] + coef * f["missing"])

            return max(offers, key=score)["ply"]

        assert picks["share"] == offers[0]["ply"]
        for k, mode, coef, skip in [
            ("listed", "rated", 0, True),
            ("weighted", "rated", WEIGHT, False),
            ("all", "rated", 1, False),
            ("matched", "rated", WEIGHT, True),
            ("flatListed", "flat", 0, True),
            ("flatWeighted", "flat", WEIGHT, False),
        ]:
            assert picks[k] == choose(mode, coef, skip)
    labels = {int(p): check_label(r) for p, r in g["labels"].items()}
    assert set(labels) == set(picks.values()) - {None}
    empty = (False, False, 0, False)
    return {k: labels.get(p, empty) for k, p in picks.items()}


def by_band(items, fn):
    return [fn([r for r in items if r[0]["band"] == b]) for b in range(4)]


def aggregate(games, run):
    items = [(g, validate(g)) for g in games]

    def overview(group):
        return dict(
            games=len(group),
            available=sum(bool(g["n"]) for g, _ in group),
            roots=sum(g["roots"] for g, _ in group),
            eligible=sum(g["n"] for g, _ in group),
            callsListed=sum(sum(t["hasError"] for t in g["offers"]) for g, _ in group if g["n"] > 1),
            callsWeighted=sum(len(g["offers"]) for g, _ in group if g["n"] > 1),
            labeled=sum(len(g["labels"]) for g, _ in group),
        )

    data = dict(
        run=run,
        siteCounts=[2082, 23703, 37824, 5717],
        coverage=by_band(items, overview),
        methods={},
        pairs={},
    )
    for method in METHODS:

        def totals(group, k=method):
            seq = [y[k] for _, y in group]
            return dict(
                errors=sum(x[0] for x in seq),
                severe=sum(x[1] for x in seq),
                lossSum=round(sum(x[2] for x in seq), 8),
                outside=sum(x[3] for x in seq),
                outsideErrors=sum(x[0] and x[3] for x in seq),
            )

        data["methods"][method] = by_band(items, totals)
    for first, second in PAIRS:

        def compare(group, a=first, b=second):
            result = dict(same=sum(bool(g["n"]) and g["picks"][a] == g["picks"][b] for g, _ in group))
            for j, field in enumerate(("errors", "severe")):
                diff = [int(y[a][j]) - int(y[b][j]) for _, y in group]
                result[field] = [diff.count(v) for v in (1, 0, -1)]
            return result

        data["pairs"][first + "-" + second] = by_band(items, compare)
    return data


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable assertions")
    p = ArgumentParser(description=__doc__)
    p.add_argument("output", type=Path)
    p.add_argument("packets", nargs="+", type=Path)
    args = p.parse_args()
    records, run = files_to_rows(args.packets)
    data = aggregate(records, run)
    args.output.write_text(json.dumps(data, sort_keys=True, indent=2) + "\n")
    print(
        "Validated",
        len(records),
        "assigned games and",
        sum(b["labeled"] for b in data["coverage"]),
        "distinct selected turns.",
    )
