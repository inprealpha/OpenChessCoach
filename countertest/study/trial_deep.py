"""Deep search for every plausible contender from each legal-move sweep."""

from trial import *


def requests():
    jobs = []
    extra = []
    for x, label, b, rows in groups():
        assert len(rows) == b.legal_moves.count()
        for i, a in enumerate(rows):
            first = x["id"] == TARGETS[0]
            m = a["m"]
            v = a["result"]["cp"]
            if label == "root":
                take = (
                    v >= rows[0]["result"]["cp"] - 300
                    or (first and m in ["e4c3", "e4f2"])
                    or (not first and m == "d8d5")
                )
                priority = 0
                if (
                    take
                    and first
                    and shape(push(b, m), x["plan"])
                    and m not in [x["stop"], x["keep"]]
                ):
                    extra.append((1, x["id"], "root_child", b, m))
            elif label.endswith("_reply"):
                take = i < 3 or v >= 45 or (not first and m == "f6h4")
                priority = 1
            else:
                take = v >= rows[0]["result"]["cp"] - 225 or i < 4
                priority = 2 if first else 3
            if take:
                jobs.append((priority, x["id"], label, b, m))
    return sorted(jobs + extra, key=lambda j: j[0])


def run():
    out = HERE / "trial_deep.jsonl"
    done = len(read_lines(out)) if out.exists() else 0
    e = engine()
    t = time.monotonic()
    try:
        with out.open("a") as f:
            for i, (_, ident, label, b, m) in enumerate(requests()):
                if i < done:
                    continue
                if label == "root_child":
                    x = next(x for x in samples() if x["id"] == ident)
                    c = push(b, m)
                    data = {"best": ev(e, c, 350000)}
                    for a in [x["plan"], x["double"]["second"]]:
                        if c.is_legal(M(a)):
                            data[a] = ev(e, push(c, a), 350000)
                    row = dict(id=ident, label=label, m=m, move=b.san(M(m)), cells=data)
                else:
                    row = dict(
                        id=ident,
                        label=label,
                        m=m,
                        move=b.san(M(m)),
                        result=analyze(e, b, m, 350000),
                    )
                f.write(json.dumps(row, separators=(",", ":")) + "\n")
                f.flush()
                if (i + 1) % 10 == 0:
                    print(i + 1, round(time.monotonic() - t, 1), flush=True)
    finally:
        e.quit()


def summarize():
    rows = read_lines("trial_deep.jsonl")
    for x, label, b, rs in groups():
        ys = sorted(
            [a for a in rows if (x["id"], label) == (a["id"], a["label"])],
            key=lambda z: -z["result"]["cp"],
        )
        print(x["id"], label, len(ys), [(w["move"], w["result"]["cp"]) for w in ys])
        if label == "root":
            for child in [j for j in rows if j["id"] == x["id"] and j["label"] == "root_child"]:
                print("   ", child["move"], {n: o["cp"] for n, o in child["cells"].items()})


if __name__ == "__main__":
    if "summary" in sys.argv:
        summarize()
    else:
        print("records", len(requests()), flush=True)
        run()
        summarize()
