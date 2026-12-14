"""Regrade the two open proposals under one 150k budget on the symmetric subset."""

from evaluate import *


def source():
    rows = zip(
        [x for x in complete() if x["double"]],
        read_lines("symmetric.jsonl"),
        read_lines("duel_grades.jsonl"),
        strict=True,
    )
    for x, s, g in rows:
        assert x["id"] == s["id"] == g["id"]
        if s["forward"]["passed"] and s["reverse"]["passed"]:
            yield x, s, g


def probe_duel(e, x, s, g):
    d = x["double"]
    p = chess.Board(x["fen"])
    cache = {}
    rout = {}
    for direction, label, q0, u, v in [
        ("forward", "stop", x["stop"], x["plan"], d["second"]),
        ("reverse", "keep", x["keep"], d["second"], x["plan"]),
    ]:
        a = rout[direction] = {}
        for method in ["material", "restricted"]:
            z = g["tests"][direction][method]
            q = z.get("q")
            r = z.get("r")
            if not q:
                a[method] = dict(result="abstain")
                continue
            assert r and q
            b = push(p, q)
            c = push(b, u)
            assert shape(b, u) == shape(push(p, x["keep"]), u) and shape(b, v) == shape(
                push(p, x["keep"]), v
            )
            if q not in cache:
                if q == q0:
                    cell = d["cells"][label]
                    best = cell["best"]["cp"]
                    right = cell["right"]["cp"]
                    gap = s[direction]["regret"]
                    wrong = cell["wrong"]
                    if wrong["pv"][0] == r:
                        reply = wrong["cp"]
                    else:
                        reply = ev(e, c, 150000, [r])["cp"]
                else:
                    gap = d["root"] - ev(e, p, 150000, [q])["cp"]
                    if gap > 135:
                        cache[q] = dict(q=q, r=r, result="unsound", gap=gap)
                        a[method] = cache[q]
                        continue
                    best = ev(e, b, 150000)["cp"]
                    right = ev(e, push(b, v), 150000)["cp"]
                    reply = ev(e, c, 150000, [r])["cp"]
                result = (
                    "accepted"
                    if gap <= 135
                    and best >= -180
                    and best + right <= 90
                    and right <= 170
                    and reply >= -90
                    and reply - right >= 170
                    else "failed"
                )
                cache[q] = dict(
                    q=q, r=r, gap=gap, best=best, right=right, reply=reply, result=result
                )
            assert cache[q]["r"] == r
            a[method] = cache[q]
    return dict(id=x["id"], direct=d["direct"], tests=rout)


def run():
    e = engine()
    out = HERE / "verified_duels.jsonl"
    done = len(read_lines(out)) if out.exists() else 0
    try:
        with out.open("a") as f:
            for i, (x, s, g) in enumerate(source()):
                if i < done:
                    continue
                y = probe_duel(e, x, s, g)
                f.write(json.dumps(y, separators=(",", ":")) + "\n")
                f.flush()
    finally:
        e.quit()


def summarize():
    ys = read_lines("verified_duels.jsonl")
    assert [y["id"] for y in ys] == [x["id"] for x, s, g in source()]
    out = {}
    for k, rows in [
        ("all", ys),
        ("direct_both", [y for y in ys if y["direct"]]),
        ("direct_one", [y for y in ys if not y["direct"]]),
    ]:
        z = out[k] = {"n": len(rows)}
        for m in ["material", "restricted"]:
            h = lambda y, d: y["tests"][d][m]["result"] == "accepted"
            z[m] = {d: sum(h(y, d) for y in rows) for d in ["forward", "reverse"]}
            z[m]["both"] = sum(h(y, "forward") and h(y, "reverse") for y in rows)
    save("verified_duels_summary.json", out)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    if "summary" not in sys.argv:
        run()
    summarize()
