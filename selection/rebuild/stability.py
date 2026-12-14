"""Compare search horizons. Counts are paired on a fixed set of decisions."""

import json
from collections import Counter

from selection import SEVERE, SOUND, cp, evaluate, horizon, rows, wc


def horizon_grade(pool, reply, u):
    best_move, best = pool[0]
    other = next((s for m, s in pool if m != u), None)
    listed = next((s for m, s in pool if m == u), None)
    top = u == best_move
    after = -cp(reply)
    played = cp(listed) if listed else after
    win_mate = listed.get("mate", 0) > 0 if listed else reply.get("mate", 0) < 0
    orig = evaluate(cp(best), played, top, win_mate)
    better = cp(other) <= after if other else top
    revised = evaluate(after if better else cp(other), after, better, reply.get("mate", 0) < 0)
    mate = reply.get("mate", 0) > 0 and listed and listed.get("mate", 0) >= 0
    conflict = abs(wc(played) - wc(after)) >= 0.20 or bool(mate)
    return orig, revised, conflict, bool(mate)


def horizon_checks(folder):
    games = rows(folder / "grades.jsonl")
    cases, result = horizon(games)
    refs = {
        level: {r["id"]: r for r in rows(folder / filename)}
        for level, filename in [
            ("D14", "horizon-14.jsonl"),
            ("D16", "horizon-16.jsonl"),
            ("D18", "horizon-18.jsonl"),
            ("SF17", "hz-ref.jsonl"),
        ]
    }
    scores = {s: Counter() for s in ("trigger", "flip", "rest")}
    for case in cases:
        ident = case["id"]
        m = games[case["j"]]["moves"]
        i = case["i"]
        u = m[i]["uci"]
        main = [(c["uci"], c["score"]) for c in m[i]["candidates"]]
        grades = {"D10": horizon_grade(main, m[i + 1]["candidates"][0]["score"], u)}
        assert grades["D10"][0][0] == (m[i]["grade"] not in SOUND)
        assert grades["D10"][2] == (case["group"] == "trigger")
        for level in refs:
            r = refs[level][ident]
            if level == "SF17":
                pool = [(r["start"]["u"], r["start"]["score"])]
                reply = r["after"]["score"]
            else:
                assert (r["f"], r["t"], r["u"]) == (case["f"], case["t"], u)
                pool = [(line["pv"][0], line["score"]) for line in r["start"]["lines"]]
                reply = r["after"]["lines"][0]["score"]
            grades[level] = horizon_grade(pool, reply, u)
        counts = scores[case["group"]]
        counts["missedMate10"] += grades["D10"][3]
        counts["flip10"] += grades["D10"][0][0] != grades["D10"][1][0]
        counts["persist14"] += grades["D14"][2]
        counts["persist18"] += grades["D18"][2]
        target = grades["D18"][0][0]
        counts["D18vsSF17"] += target != grades["SF17"][0][0]
        for level in ("D16", "D18", "SF17"):
            y = grades[level][0]
            choices = dict(
                root=grades["D10"][0],
                reply=grades["D10"][1],
                deeper=grades["D14"][0],
                adaptive=grades["D14"][int(grades["D14"][2])],
            )
            for key, value in choices.items():
                counts[f"{key} vs {level}"] += value[0] != y[0]
                counts[f"{key} false sound vs {level}"] += y[0] and not value[0]
                counts[f"{key} severe vs {level}"] += value[1] != y[1]
                counts[f"{key} loss vs {level}"] += abs(value[2] - y[2])
    for counts in scores.values():
        for key in counts:
            if " loss vs " in key:
                counts[key] = round(counts[key], 8)
    result["checks"] = scores
    return result


def fresh_checks(folder, native, filename):
    r = json.loads((folder / filename).read_text())
    before = {v["id"]: v for v in r["labels"]}
    after = {v["id"]: v for v in r["deeper"]}
    assert {k for k, v in before.items() if v["flip"] or v["clash"]} == set(after)
    counts = {k: Counter() for k in ("all", "flagged", "flipOnly", "clash", "retained")}
    labels = {}
    flags = {}
    for k, v in before.items():
        i, p = map(int, k.split("-"))
        y, severe = native[i, p][:2]
        flags[i, p] = k in after
        orig = v["grade"] not in SOUND
        labels[i, p] = (orig, v["grade"] in SEVERE, v["harm"])
        for name in ["all", "flagged" if k in after else "retained"] + (
            ["clash" if v["clash"] else "flipOnly"] if k in after else []
        ):
            result = counts[name]
            result["n"] += 1
            result["drawAdjustment"] += v["drawAdjustment"]
            result["flip"] += v["flip"]
            result["clash"] += v["clash"]
            result["missedMate"] += v["missed"]
            result["D14"] += orig != y
            result["D14severe"] += (v["grade"] in SEVERE) != severe
            result["D14falseSound"] += y and not orig
            if k in after:
                w = after[k]
                d18 = w["grade"] not in SOUND
                result["trustReply"] += (v["adjusted"] not in SOUND) != y
                result["D18"] += d18 != y
                result["trustReply18"] += (w["adjusted"] not in SOUND) != y
                result["reply14VsD18"] += (v["adjusted"] not in SOUND) != d18
                result["D18severe"] += (w["grade"] in SEVERE) != severe
                result["D18falseSound"] += y and not d18
                result["corrected"] += orig != y and d18 == y
                result["new"] += orig == y and d18 != y
                result["D18persist"] += w["clash"] or w["flip"]
                adjusted = w["adjusted"] if w["clash"] else w["grade"]
                result["D18adaptive"] += (adjusted not in SOUND) != y
    return labels, counts, flags
