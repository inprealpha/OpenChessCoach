"""Cross-check the meaningful two-direction test at the same budget as the retained cell searches."""

from evaluate import *


def run():
    out = HERE / "symmetric.jsonl"
    e = engine()
    done = len(read_lines(out)) if out.exists() else 0
    try:
        with out.open("a") as f:
            for i, x in enumerate(y for y in complete() if y["double"]):
                if i < done:
                    continue
                p = chess.Board(x["fen"])
                z = x["double"]
                actual = ev(e, p, 150000, [x["real"]])
                values = {x["real"]: actual["cp"], x["other"]: z["alternative"]}
                row = dict(id=x["id"], actual=actual, root=z["root"])
                for name, q, label in [
                    ("forward", x["stop"], "stop"),
                    ("reverse", x["keep"], "keep"),
                ]:
                    c = z["cells"][label]
                    passed = bool(
                        z["root"] - values[q] <= 135
                        and c["best"]["cp"] >= -180
                        and c["wrong"]["cp"] >= -90
                        and c["wrong"]["cp"] - c["right"]["cp"] >= 170
                        and c["right"]["cp"] <= 170
                        and c["best"]["cp"] + c["right"]["cp"] <= 90
                    )
                    row[name] = dict(
                        regret=z["root"] - values[q],
                        passed=passed,
                        profitable=c["wrong"]["cp"] >= -90,
                        competitive=c["best"]["cp"] >= -180,
                    )
                f.write(json.dumps(row, separators=(",", ":")) + "\n")
                f.flush()
    finally:
        e.quit()


def analyze():
    rows = list(
        zip(
            [x for x in complete() if x["double"]],
            read_lines("symmetric.jsonl"),
            read_lines("duel_grades.jsonl"),
            strict=True,
        )
    )
    assert all(x["id"] == s["id"] == g["id"] for x, s, g in rows)
    out = {}

    def ok(s):
        return s["forward"]["passed"] and s["reverse"]["passed"]

    for label, gr in [
        ("all", rows),
        ("direct_both", [(x, s, g) for x, s, g in rows if x["double"]["direct"]]),
        ("direct_one", [(x, s, g) for x, s, g in rows if not x["double"]["direct"]]),
    ]:
        valid = [(x, s, g) for x, s, g in gr if ok(s)]
        z = out[label] = {
            "count": len(gr),
            "valid_150k": len(valid),
            "valid_boards": len(set(x["fen"] for x, s, g in valid)),
            "valid_players": len(set(x["player"] for x, s, g in valid)),
        }
        for nm in ("forward", "reverse"):
            z[nm] = {
                "root_fails": sum(s[nm]["regret"] > 135 for x, s, g in gr),
                "punish_fails": sum(not s[nm]["profitable"] for x, s, g in gr),
                "best_fails": sum(not s[nm]["competitive"] for x, s, g in gr),
            }
        for method in ("chosen", "material", "restricted", "blind"):

            def works(g, d):
                return g["tests"][d][method]["result"] in (
                    "accepted",
                    "defense only",
                    "reply fails",
                )

            passes = lambda g, d: g["tests"][d][method]["result"] == "accepted"
            z[method] = {
                "both_choices_50k": sum(
                    works(g, "forward") and works(g, "reverse") for x, s, g in valid
                ),
                "both_complete_50k": sum(
                    passes(g, "forward") and passes(g, "reverse") for x, s, g in valid
                ),
            }
    save("symmetric_summary.json", out)
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    if "summary" not in sys.argv:
        run()
    analyze()
