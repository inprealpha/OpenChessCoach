"""Audit legal alternatives for two short, previously identified examples.
Every root move, repair and reply gets a 50k root-restricted search. The code
then revisits contenders and source moves at 350k, including all check evasions.
"""

from evaluate import *

TARGETS = ["ordinary/23/7/69", "ordinary/29/3/31"]


def samples():
    return [x for x in complete() if x["id"] in TARGETS]


def setup(x, k):
    return (
        (x["stop"], x["plan"], x["double"]["second"])
        if k == "forward"
        else (x["keep"], x["double"]["second"], x["plan"])
    )


def spectrum(x):
    p = chess.Board(x["fen"])
    yield "root", p
    for k in ("forward", "reverse"):
        q, u, v = setup(x, k)
        b = push(p, q)
        c = push(b, u)
        yield k + "_repair", b
        yield k + "_reply", c


def analyze(e, b, m, nodes):
    info = ev(e, b, nodes, [m])
    info["san"] = b.variation_san([M(a) for a in info["pv"]])
    return info


def run():
    out = HERE / "trial_screen.jsonl"
    done = len(read_lines(out)) if out.exists() else 0
    e = engine()
    try:
        with out.open("a") as f:
            i = 0
            for x in samples():
                for label, b in spectrum(x):
                    for m in sorted(b.legal_moves, key=lambda t: t.uci()):
                        i += 1
                        if i <= done:
                            continue
                        z = analyze(e, b, m.uci(), 50000)
                        row = dict(id=x["id"], label=label, m=m.uci(), move=b.san(m), result=z)
                        f.write(json.dumps(row, separators=(",", ":")) + "\n")
                        f.flush()
                    print(x["id"], label, i, flush=True)
    finally:
        e.quit()


def groups():
    data = read_lines("trial_screen.jsonl")
    for x in samples():
        for label, b in spectrum(x):
            rows = sorted(
                [v for v in data if v["id"] == x["id"] and v["label"] == label],
                key=lambda v: -v["result"]["cp"],
            )
            yield x, label, b, rows


def short():
    for x, label, b, rows in groups():
        print(
            x["id"],
            label,
            len(rows),
            [
                (a["move"], a["result"]["cp"])
                for a in rows
                if a["result"]["cp"] >= -200 or a in rows[:4]
            ],
        )


def run_check():
    x = samples()[0]
    p = chess.Board(x["fen"])
    b = push(push(push(p, "c6e6"), "a4c2"), "e4c3")
    assert b.is_check()
    out = []
    e = engine()
    try:
        for m in sorted(b.legal_moves, key=lambda t: t.uci()):
            c = push(b, m)
            assert c.is_legal(M("c3d1"))
            after = push(c, "c3d1")
            recaps = [after.san(v) for v in after.generate_legal_captures(to_mask=chess.BB_D1)]
            result = analyze(e, c, "c3d1", 350000)
            best = ev(e, c, 350000)
            out.append(
                dict(evasion=b.san(m), uci=m.uci(), recaptures=recaps, reply=result, best=best)
            )
        save("evasions.json", out)
    finally:
        e.quit()


if __name__ == "__main__":
    if "summary" in sys.argv:
        short()
    elif "check" in sys.argv:
        run_check()
    else:
        run()
