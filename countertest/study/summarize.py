from counter import *
from statistics import mean, median


def bootstrap(rows, fn, N=5000):
    by_user = collections.defaultdict(list)
    for x, y in rows:
        by_user[x["player"]].append(fn(x, y))
    stats = [(sum(a), len(a)) for a in by_user.values()]
    rng = random.Random(143190)

    def draw():
        r = rng.choices(stats, k=len(stats))
        return sum(v[0] for v in r) / sum(v[1] for v in r)

    draws = sorted(draw() for i in range(N))
    return [
        round(v, 5)
        for v in (mean(fn(x, y) for x, y in rows), draws[int(0.025 * N)], draws[int(0.975 * N)])
    ]


def metrics(x, y, method):
    q = y["choices"][method]
    a = y["answers"].get(q, {})
    return dict(
        proposed=q is not None,
        denies=bool(a.get("denies")),
        same=bool(a.get("shape")),
        sound=bool(a.get("sound")),
        exact=q == x["stop"],
        exact_and_reply=q == x["stop"] and a.get("r") == x["reply"],
        viable_choice=bool(a.get("works")),
        accepted=bool(a.get("passes")),
        alternative=bool(a.get("passes") and q != x["stop"]),
        reply_90=bool(a.get("passes") and a["bestc"]["cp"] - a["rs"]["cp"] <= 90),
        strict_90=bool(
            a.get("passes")
            and a["bestc"]["cp"] - a["rs"]["cp"] <= 90
            and x["deep"]["base"]["cp"] - a["qs"]["cp"] <= 90
        ),
        within_90=bool(a.get("passes") and x["deep"]["base"]["cp"] - a["qs"]["cp"] <= 90),
        within_50=bool(a.get("passes") and x["deep"]["base"]["cp"] - a["qs"]["cp"] <= 50),
        child_optimism=bool(a.get("passes") and x["deep"]["base"]["cp"] + a["bestb"]["cp"] > 135),
        material=bool(a.get("material")),
        known_allow=q == x["keep"],
    )


def stats(rows):
    out = {
        "count": len(rows),
        "games": len(set((x["player"], x["game"]) for x, y in rows)),
        "players": len(set(x["player"] for x, y in rows)),
        "unique_boards": len(set(x["fen"] for x, y in rows)),
    }
    for name in [
        "canonical",
        "legal_denial",
        "maia_blind",
        "engine_blind",
        "max_gain_safe",
        "screened_engine",
    ]:
        names = [metrics(x, y, name) for x, y in rows]
        out[name] = {k: sum(a[k] for a in names) for k in names[0]}
    return out


def summary():
    xs = list(complete())
    rows = list(zip(xs, read_lines("graded.jsonl"), strict=True))
    assert all(x["id"] == y["id"] for x, y in rows)
    overall = stats(rows)
    summary = {"overall": overall}
    for subset, fn in [
        ("ordinary", lambda x: x["typ"] == "ordinary"),
        ("correction", lambda x: x["typ"] == "correction"),
        ("double", lambda x: bool(x["double"])),
        ("competitive", lambda x: abs(x["deep"]["base"]["cp"]) <= 100),
        ("real_bad", lambda x: x["kind"] == "real_bad"),
    ]:
        summary[subset] = stats([(x, y) for x, y in rows if fn(x)])
    methods = ["maia_blind", "engine_blind", "max_gain_safe", "screened_engine"]
    diffs = {}
    for name in methods:
        diffs[name] = bootstrap(rows, lambda x, y: metrics(x, y, name)["accepted"])
    for a, b in [
        ("max_gain_safe", "maia_blind"),
        ("max_gain_safe", "engine_blind"),
        ("screened_engine", "max_gain_safe"),
        ("screened_engine", "engine_blind"),
    ]:
        diffs[a + " - " + b] = bootstrap(
            rows, lambda x, y: metrics(x, y, a)["accepted"] - metrics(x, y, b)["accepted"]
        )
    summary["player_cluster_descriptive_intervals"] = diffs
    summary["unsound_canonical"] = [
        r["id"] for x, r in rows if not metrics(x, r, "canonical")["sound"]
    ]
    sizes = {}
    for k, fn in [
        ("possible", lambda m: True),
        ("same target", lambda m: m["shape"]),
        ("deniable", lambda m: m["denies"]),
        ("same coords different action", lambda m: not m["shape"] and not m["denies"]),
        ("same action and gain", lambda m: m["shape"] and m["gain"] >= 2),
        ("same action gain and safe", lambda m: m["shape"] and m["gain"] >= 2 and m["loss"] <= 0),
    ]:
        ms = read_lines("menu.jsonl")
        amounts = [sum(fn(a) for a in m["menu"]) for m in ms]
        sizes[k] = dict(
            total=sum(amounts),
            nonzero=sum(a > 0 for a in amounts),
            median=median(amounts),
            mean_fraction=mean(a / len(m["menu"]) for a, m in zip(amounts, ms)),
        )
    summary["sizes"] = sizes
    summary["at_least_two_accepted_first_moves"] = sum(
        len(set(q for q, a in r["answers"].items() if a.get("passes") or a.get("works"))) > 1
        for x, r in rows
    )
    summary["at_least_two_accepted_lines"] = sum(
        len(set(q for q, a in r["answers"].items() if a.get("passes"))) > 1 for x, r in rows
    )
    summary["at_least_one_accepted_nonauthor_line"] = sum(
        any(q != x["stop"] and a.get("passes") for q, a in r["answers"].items()) for x, r in rows
    )
    summary["plan_blind_root_over_180_bad"] = sum(x["deep"]["base"]["cp"] < -180 for x, r in rows)
    summary["opponent_was_unconvincing_by_child_proxy"] = sum(
        x["deep"]["base"]["cp"] + x["deep"]["ideal"]["cp"] > 135 for x, r in rows
    )
    summary["unsound_child_proxy"] = sum(
        x["deep"]["base"]["cp"] + x["deep"]["repair"]["cp"] > 135 for x, r in rows
    )
    save("open_summary.json", summary)
    print(json.dumps(overall, indent=2))
    print("player cluster", diffs)
    print({k: v for k, v in summary.items() if not isinstance(v, dict)})


def duel_summary():
    rows = list(
        zip([x for x in complete() if x["double"]], read_lines("duel_grades.jsonl"), strict=True)
    )
    assert all(x["id"] == y["id"] for x, y in rows)
    groups = {}
    for k, group in [
        ("all", rows),
        ("direct_both", [(x, y) for x, y in rows if x["double"]["direct"]]),
        ("direct_one", [(x, y) for x, y in rows if not x["double"]["direct"]]),
    ]:
        z = groups[k] = {"count": len(group), "boards": len(set(x["fen"] for x, y in group))}
        for method in ["blind", "material", "restricted", "chosen"]:
            z[method] = {}
            for name in ["forward", "reverse"]:
                c = collections.Counter(y["tests"][name][method]["result"] for x, y in group)
                z[method][name] = dict(
                    c, defense_ok=c["accepted"] + c["defense only"] + c["reply fails"]
                )
            z[method]["both"] = sum(
                all(
                    y["tests"][name][method]["result"] == "accepted"
                    for name in ["forward", "reverse"]
                )
                for x, y in group
            )
            z[method]["both_defense_ok"] = sum(
                all(
                    y["tests"][name][method]["result"]
                    in ("accepted", "defense only", "reply fails")
                    for name in ["forward", "reverse"]
                )
                for x, y in group
            )
    save("duel_summary.json", groups)
    print(json.dumps(groups, indent=1))


if __name__ == "__main__":
    if "duel" in sys.argv:
        duel_summary()
    else:
        summary()
