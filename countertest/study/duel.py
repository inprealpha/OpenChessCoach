"""Is the specific intention necessary? Ask twice on the same unlabelled root.
Require a sound first move that discriminates, a concrete punishment, and a legal safe replacement.
The two actions are supplied. No branch candidates are supplied.
"""

from evaluate import *
from generate import options, rank_seed


def propose(x, menu):
    p = chess.Board(x["fen"])
    u = x["plan"]
    v = x["double"]["second"]
    d = options(p, v, shape(push(p, x["stop"]), v))
    pairs = []
    for first, second in zip(menu["menu"], d, strict=True):
        assert first["q"] == second["q"]
        if first["shape"] and second["shape"]:
            pairs.append((first, second))
    y = {"id": x["id"], "both_legal": len(pairs), "directions": {}}
    for name, order in [("forward", pairs), ("reverse", [(b, a) for a, b in pairs])]:
        attempted = u if name == "forward" else v
        replacement = v if name == "forward" else u
        candidates = [(a, b) for a, b in order if a["gain"] >= 2 and a.get("r") and b["gain"] <= 0]
        choices = {a["q"]: a["r"] for a, b in candidates}
        top = min(
            candidates,
            key=lambda ab: (
                ab[0]["loss"] > 0,
                -ab[0]["gain"],
                ab[0]["loss"],
                rank_seed(p, attempted, ab[0]["q"]),
            ),
            default=(None, None),
        )[0]
        y["directions"][name] = dict(
            u=attempted, v=replacement, candidates=choices, top=top["q"] if top else None
        )
    return y


def make():
    rows = []
    for x, menu in zip(complete(), read_lines("menu.jsonl"), strict=True):
        if not x["double"]:
            continue
        assert x["id"] == menu["id"]
        y = propose(x, menu)
        rows.append(y)
    save_lines("duels.jsonl", rows)
    for name in ("forward", "reverse"):
        z = [row["directions"][name] for row in rows]
        expected = [x["stop" if name == "forward" else "keep"] for x in complete() if x["double"]]
        print(
            name,
            "any",
            sum(bool(a["top"]) for a in z),
            "total",
            sum(len(a["candidates"]) for a in z),
            "canonical present",
            sum(e in a["candidates"] for a, e in zip(z, expected)),
            "canonical recovered",
            sum(e == a["top"] for a, e in zip(z, expected)),
        )


def retrieve(x, method, q, p, cache, e):
    # 50k full-depth values for BOTH actions, root and child. Inputs never returned to proposer.
    if q in cache:
        return cache[q]
    u = x["plan"]
    v = x["double"]["second"]
    b = push(p, q)
    d = x["deep"]
    root = d["base"]
    candidate = method["answers"].get(q, {})
    qs = candidate.get("qs") or (d["other"] if q == x["other"] else ev(e, p, 50000, [q]))
    r = dict(
        root=root["cp"],
        qs=qs["cp"],
        regret=root["cp"] - qs["cp"],
        sound=root["cp"] - qs["cp"] <= 135,
        branches={},
    )
    cache[q] = r
    if not r["sound"]:
        return r
    for action, k in [(u, "bad" if q == x["stop"] else "good"), (v, None)]:
        if not shape(b, action) or shape(b, action) != shape(push(p, x["keep"]), action):
            return r
    bb = candidate.get("bestb") or (
        d["repair"] if q == x["stop"] else d["ideal"] if q == x["keep"] else ev(e, b)
    )
    r["best"] = bb["cp"]
    if bb["cp"] < -180:
        return r
    for action in [u, v]:
        c = push(b, action)
        if action == u:
            ec = candidate.get("bestc") or (
                d["bad"] if q == x["stop"] else d["good"] if q == x["keep"] else ev(e, c)
            )
        else:
            ec = ev(e, c)
        r["branches"][action] = dict(cp=ec["cp"], pv=ec["pv"][:4])
    return r


def grade(x, method, p, cache, e, case, q):
    if not q:
        return {"result": "abstain"}
    u = case["u"]
    v = case["v"]
    r = case["candidates"].get(q)
    z = retrieve(x, method, q, p, cache, e)
    row = dict(q=q, r=r)
    if not z["sound"]:
        return dict(row, result="unsound")
    if len(z["branches"]) != 2:
        return dict(row, result="changed action or uncompetitive")
    wu = z["branches"][u]
    wv = z["branches"][v]
    if wv["cp"] > 170 or z["best"] + wv["cp"] > 90:
        return dict(row, result="replacement unsafe")
    if wu["cp"] < -90 or wu["cp"] - wv["cp"] < 170:
        return dict(row, result="no separation")
    if not r:
        return dict(row, result="defense only")
    if wu["pv"][:1] == [r]:
        rr = wu["cp"]
    else:
        rr = ev(e, push(push(p, q), u), 50000, [r])["cp"]
    ok = rr >= -90 and rr - wv["cp"] >= 170
    return dict(row, result="accepted" if ok else "reply fails", reply=rr)


def run():
    e = engine()
    out = HERE / "duel_grades.jsonl"
    done = len(read_lines(out)) if out.exists() else 0
    methods = {r["id"]: r for r in read_lines("graded.jsonl")}
    t = time.monotonic()
    try:
        with out.open("a") as f:
            for i, (x, y) in enumerate(
                zip([x for x in complete() if x["double"]], read_lines("duels.jsonl"), strict=True)
            ):
                if i < done:
                    continue
                assert x["id"] == y["id"]
                p = chess.Board(x["fen"])
                cache = {}
                g = methods[x["id"]]
                row = dict(id=x["id"], tests={}, evaluations=cache)
                for direction, case in y["directions"].items():
                    seq = sorted(case["candidates"])
                    target = (
                        seq[0] if len(seq) == 1 else ev(e, p, 2500, seq)["pv"][0] if seq else None
                    )
                    picks = {
                        "blind": g["choices"]["engine_blind"],
                        "material": case["top"],
                        "restricted": target,
                        "chosen": x["stop" if direction == "forward" else "keep"],
                    }
                    row["tests"][direction] = {
                        name: grade(x, g, p, cache, e, case, q) for name, q in picks.items()
                    }
                f.write(json.dumps(row, separators=(",", ":")) + "\n")
                f.flush()
                if (i + 1) % 10 == 0:
                    print("graded", i + 1, round(time.monotonic() - t, 1), flush=True)
    finally:
        e.quit()


if __name__ == "__main__":
    if "make" in sys.argv:
        make()
    else:
        run()
