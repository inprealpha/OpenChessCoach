"""Deterministic contract audit and synthetic trade-off grid. No real learners."""
from collections import Counter
from itertools import product
from coach import baseline, decide
from lesson import select


def card(name="a", **changes):
    return dict(dict(id=name, board=name, topic=name, game="new", day=10,
                     ready=True, tier=2, show_s=12, try_s=32), **changes)


def event(topic, result, day=9, board=None):
    return dict(topic=topic, result=result, day=day, board=board or f"{topic}-{day}")


def cases():
    histories = [
        [], [event("b", "helped")], [event("b", "helped", 2)],
        [event("a", "miss", 8), event("a", "miss")],
        [event("a", "miss", 8), event("a", "miss"), event("a", "shown", 10)],
        [event("a", "miss", 7), event("a", "miss", 8), event("b", "helped")],
        [event("a", "declined", board="a")],
    ]
    alternatives = [
        card("b", try_s=36), card("b", try_s=70), card("b", tier=1),
        card("b", game="old", day=9), card("b", game=None, day=0),
    ]
    goals = [{}, {"topic": "a"}, {"game": "new"}]
    for hist, other, goal, sec, pref, mode, due, block, ready, repeat in product(
        histories, alternatives, goals, (0, 12, 32, 45, 90), (None, "try", "show"),
        ("auto", "try", "show", "stop"), (None, 10, 11), (0, 1), (0, 1), (0, 1)
    ):
        mem = {"history": hist, "avoid": ["b"] if block else []}
        if pref:
            mem["prefer"] = pref
        if due:
            mem["return"] = {"topic": "b", "due": due, "through": due + 1}
        if repeat:
            mem["history"] = [event("b", "shown", day=1, board="b")] + hist
        yield dict(day=10, cards=[card(), dict(other, ready=bool(ready))],
                   goal=goal, mode=mode, seconds=sec, memory=mem)


def check(request, decision):
    """Different formulation of contractual constraints; no scores for style."""
    mem, goal = request.get("memory", {}), request.get("goal", {})
    seen = {e["board"] for e in mem.get("history", [])}
    mode = request.get("mode", "auto")
    if mode == "auto":
        mode = mem.get("prefer", "auto")
    valid, checks = set(), set()
    due = mem.get("return")
    for c in request["cards"]:
        if not c["ready"] or not goal.items() <= c.items():
            continue
        if "id" not in goal:
            if c["board"] in seen:
                continue
            if "topic" not in goal and c["topic"] in mem.get("avoid", []):
                continue
        for action in ("show", "try"):
            t = c[action + "_s"]
            if mode in ("auto", action) and t <= request.get("seconds", 90):
                entry = (c["id"], action, t)
                valid.add(entry)
                if (due and due["due"] <= request["day"] <= due["through"]
                        and c["topic"] == due["topic"] and action == "try"
                        and c["board"] not in seen):
                    checks.add(entry)
    obs = decision["id"], decision["action"], decision["seconds"]
    assert obs in (checks or valid or {(None, "pass", 0)}), (request, decision)
    assert decision["opening"] == {"pass":"none", "try":"move", "show":"line"}[obs[1]]


def narrow(request):
    """A conservative challenger which never lengthens the default reservation."""
    a, b = decide(request), baseline(request)
    return b if a["seconds"] > b["seconds"] else a


def opportunities():
    """Matched opportunities with no infeasible inputs or explicit constraints."""
    for evidence, alt, pressure in product(
        ("none", "helped", "misses", "both"),
        ("equal", "plus4", "plus38", "smaller", "older", "exercise"),
        (32, 45, 90)
    ):
        h = []
        if evidence in ("misses", "both"):
            h += [event("a", "miss", 7), event("a", "miss", 8)]
        if evidence in ("helped", "both"):
            h += [event("b", "helped")]
        b = card("b", **{"equal":{}, "plus4":{"try_s":36}, "plus38":{"try_s":70},
                        "smaller":{"tier":1}, "older":{"day":9, "game":"old"},
                        "exercise":{"game":None, "day":0}}[alt])
        yield dict(day=10, cards=[card(), b], memory={"history":h}, seconds=pressure)


def score(requests):
    metrics = {f.__name__: Counter() for f in (baseline, decide, narrow, select)}
    for r in requests:
        default = baseline(r)
        for f in (baseline, decide, narrow, select):
            row, y = metrics[f.__name__], f(r)
            check(r, y)
            delta = y["seconds"] - default["seconds"]
            row.update(cases=1, moved=int(y["id"] != default["id"]),
                       showed=int(y["action"] == "show"), passed=int(y["action"] == "pass"),
                       extra=max(delta, 0), saved=max(-delta, 0))
            row["max_extra"] = max(delta, row["max_extra"])
    return metrics


if __name__ == "__main__":
    for label, grid in (("feasible", opportunities), ("contracts", cases)):
        print(label)
        for name, counts in score(grid()).items():
            print(f"  {name:<9} {dict(counts)}")
