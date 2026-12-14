"""Check the mentor supply counts against the shared exercise records.

Run with Python 3.10+ and the countertest/study folder as the argument.
The optional --engine path rechecks the 113 additional forced searches with
chess 1.11.2 and Stockfish 17.1. Keep assertions enabled. No network is used.

The archive includes aggregate early rejections and observations from the
selected examples. This check cannot repeat raw sampling, forecast generation
or the original engine screening. The 384-game denominator is
the study design of twelve games per held-out account.
"""
import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median


def by_id(folder, name):
    rows = [json.loads(x) for x in (folder / name).read_text().splitlines()]
    result = {r["id"]: r for r in rows}
    assert len(result) == len(rows)
    return result


def check_scores(binary, cases, scores):
    import chess
    import chess.engine
    from hashlib import sha256

    expected = "38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6"
    assert sha256(binary.read_bytes()).hexdigest() == expected
    with chess.engine.SimpleEngine.popen_uci(str(binary.resolve())) as engine:
        engine.configure({"Threads": 1, "Hash": 16})
        for key, cp in scores.items():
            case = cases[key]
            b = chess.Board(case["fen"])
            m = b.parse_uci(case["real"])
            engine.configure({"Clear Hash": None})
            result = engine.analyse(b, chess.engine.Limit(nodes=50000), root_moves=[m])
            assert result["score"].pov(b.turn).score(mate_score=10000) == cp, key
    print("Rechecked the", len(scores), "additional forced searches.")


def screen(cases, grades, scores):
    keep = []
    needed = set()
    for key, case in cases.items():
        d = case["deep"]
        best = d["base"]["cp"]
        # A separate child search gives a second estimate of each move's cost.
        if best + max(d["repair"]["cp"], d["ideal"]["cp"]) > 135:
            continue
        if best - d["other"]["cp"] > 135:
            continue
        actual = grades[key]["answers"].get(case["real"])
        if actual is not None:
            forced = actual["qs"]["cp"]
        else:
            needed.add(key)
            forced = scores[key]
        if best - forced <= 135:
            keep.append(case)
    assert needed == set(scores) and len(scores) == 113
    return keep


def reversal(case, symmetric):
    # Retest both setups at 150,000 nodes. The reverse-direction cap here
    # allows 160 cp. The separate countertest audit caps both at 90 cp.
    d = case["double"]
    if not d:
        return False
    best = d["root"]
    if best - min(d["alternative"], symmetric[case["id"]]["actual"]["cp"]) > 135:
        return False
    for side, cap in (("stop", 90), ("keep", 160)):
        row = d["cells"][side]
        root = row["best"]["cp"]
        good = -row["right"]["cp"]
        bad = -row["wrong"]["cp"]
        if (best + root > 135 or good < -170 or root - good > 90
                or bad > cap or good - bad < 170):
            return False
    return True


def observed(cases, ordinary, games):
    from random import Random
    observations = json.loads(Path(__file__).with_name("observations.json").read_text())
    policy = observations["policy"]
    assert set(policy) == {k for k, case in cases.items() if case["typ"] == "ordinary"}
    assert len(policy) + sum(r["cases"] for r in observations["rejected"]) == 274
    rates = [len(games[p]) for p in sorted(games)]
    rng = Random(97825)
    samples = sorted(sum(rng.choices(rates, k=32)) / 384 for _ in range(5000))
    interval = [round(samples[i] * 100, 1) for i in (125, 4875)]
    assert interval == [51.0, 64.3]
    assert Counter(x['player'] % 4 for x in ordinary) == {0: 40, 1: 49, 2: 59, 3: 74}
    print("274 initial screens, 255 first checks, 222 final examples. Bootstrap interval", interval)
    chosen = [policy[x["id"]] for x in ordinary]
    assert sum(a["actual"] <= 5 for a in chosen) == 197
    assert sum(a["alternative"] <= 5 for a in chosen) == 168
    assert sum(a["punishment"] == 1 for a in chosen) == 218
    exact = extra = immediate = changed = 0
    for x, a in zip(ordinary, chosen, strict=True):
        if (a["setup"], a["reply"]) == (x["stop"], x["reply"]):
            exact += 1
        elif a["setup"] != x["keep"] and a["reply"]:
            s = a["scores"]
            if (s["parent"] - s["other"] <= 135 and s["parent"] + s["repair"] <= 135
                    and s["repair"] >= -180 and s["reply"] >= -90
                    and s["repair"] + s["reply"] >= 170):
                extra += 1
                immediate += int(a["immediate"])
                changed += int(not a["same_action"])
    assert (exact, extra, immediate, changed) == (53, 19, 13, 1)
    print("Top five ranks 197 and 168. First replies 218. Exact and additional lines", exact, extra)
    later = observations["later"]
    assert sum(x["count"] for x in later if x["threat"]) == 821
    assert sum(x["count"] for x in later if x["large_loss"]) == 298
    assert sum(x["count"] for x in later if x["large_loss"] and x["top_reply"]) == 16
    print("Later threats 821, large losses 298, matching losses 16.")


def same_family(ordinary):
    def role(fen, square):
        row = fen.split()[0].split("/")[8 - int(square[1])]
        expanded = "".join("." * int(c) if c.isdigit() else c for c in row)
        return expanded[ord(square[0]) - ord("a")].lower()

    def keys(x):
        family = "mate" if x["tag"] == "mate" else (
            "landing" if x["reply"][2:4] == x["plan"][2:4] else "elsewhere")
        return (family, (x["plan"], x["reply"]),
                (family, role(x["fen"], x["plan"][:2]), x["reply"][2:4]),
                " ".join(x["fen"].split()[:4]))

    counts = []
    for p in sorted({x["player"] for x in ordinary}):
        rows = sorted((x for x in ordinary if x["player"] == p), key=lambda x: x["game"])
        early = [keys(x) for x in rows if x["game"] < 3]
        if not early:
            counts.append(0)
            continue
        seen = [set(v) for v in zip(*early)]
        n = 0
        for x in rows:
            if x["game"] < 3:
                continue
            fields = keys(x)
            if fields[0] != early[0][0] or any(fields[i] in seen[i] for i in (1, 2, 3)):
                continue
            for i in (1, 2, 3):
                seen[i].add(fields[i])
            n += 1
        counts.append(n)
    assert [sum(k >= n for k in counts) for n in (1, 2)] == [24, 18]
    print("Later same-family examples for 24 accounts, with two or more for 18.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    parser.add_argument("--engine", type=Path)
    args = parser.parse_args()
    cases = by_id(args.study, "cases.jsonl")
    grades = by_id(args.study, "graded.jsonl")
    symmetric = by_id(args.study, "symmetric.jsonl")
    scores = json.loads(Path(__file__).with_name("actual-scores.json").read_text())
    assert Counter(x["typ"] for x in cases.values()) == {"ordinary": 255, "correction": 57}
    assert cases.keys() == grades.keys()
    assert set(symmetric) == {key for key, x in cases.items() if x["double"]}
    if args.engine:
        check_scores(args.engine, cases, scores)
    keep = screen(cases, grades, scores)
    ordinary = [x for x in keep if x["typ"] == "ordinary"]
    assert len(ordinary) == 222 and len(keep) - len(ordinary) == 40
    games = defaultdict(set)
    for x in ordinary:
        games[x["player"]].add(x["game"])
    counts = list(map(len, games.values()))
    assert len(games) == 32 and sum(counts) == len(ordinary)
    assert (min(counts), median(counts), max(counts)) == (1, 7, 11)
    assert sum(min(v) < 3 <= max(v) for v in games.values()) == 27
    assert sum(x["kind"] == "real_bad" for x in ordinary) == 12
    assert sum(x["tag"] != "mate" and x["plan"][2:4] != x["reply"][2:4] for x in ordinary) == 125
    assert sum(x["prior"]["keep"]["p"] > x["prior"]["stop"]["p"] for x in ordinary) == 221
    print("Retained 222 ordinary examples and 40 corrections.")
    print("27 of 32 accounts had at least one early and one later example.")
    print("12 recorded mistakes, 125 captures elsewhere, 221 correct policy choices.")
    observed(cases, ordinary, games)
    same_family(ordinary)
    two = [x for x in keep if reversal(x, symmetric)]
    regular = [x for x in two if x["typ"] == "ordinary"]
    assert len(regular) == 41 and len({x["player"] for x in regular}) == 18
    assert sum(bool(x["double"]["direct"]) for x in regular) == 24
    assert len(two) == 46 and len({(x["player"], x["game"]) for x in two}) == 45
    assert len({x["player"] for x in two}) == 21
    print("41 ordinary reversals across 18 accounts, 24 with two immediate witnesses.")
    print("46 reversals including corrections, in 45 distinct games across 21 accounts.")


if __name__ == "__main__":
    main()
