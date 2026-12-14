"""Independent 350k-node stress tests of two readable, retrospectively selected double cases."""

from evaluate import *


def line(b, ss):
    return b.variation_san([M(s) for s in ss])


def run(nodes=350000):
    e = engine()
    ids = ["ordinary/23/7/69", "ordinary/29/3/31"]
    try:
        with (HERE / "contrast_examples.jsonl").open("w") as f:
            for x in complete():
                if x["id"] not in ids:
                    continue
                p = chess.Board(x["fen"])
                z = x["double"]
                root = ev(e, p, nodes)
                y = dict(id=x["id"], fen=x["fen"], root=root, branches={})
                for k, q in [("stop", x["stop"]), ("keep", x["keep"])]:
                    b = push(p, q)
                    r0 = ev(e, p, nodes, [q])
                    best = ev(e, b, nodes)
                    a = dict(q=q, regret=root["cp"] - r0["cp"], best=best)
                    for cell, m in [
                        ("wrong", x["plan"] if k == "stop" else z["second"]),
                        ("right", z["second"] if k == "stop" else x["plan"]),
                    ]:
                        c = push(b, m)
                        after = ev(e, c, nodes)
                        a[cell] = dict(
                            m=m, cp=after["cp"], line=line(p, [q, m] + after["pv"]), pv=after["pv"]
                        )
                        if cell == "wrong":
                            target = z["cells"][k][cell]["pv"][0]
                            chk = ev(e, c, nodes, [target])
                            a[cell]["source_reply"] = dict(
                                score=chk["cp"], line=line(p, [q, m] + chk["pv"])
                            )
                    a["gap"] = a["wrong"]["cp"] - a["right"]["cp"]
                    a["right_regret"] = best["cp"] + a["right"]["cp"]
                    y["branches"][k] = a
                f.write(json.dumps(y, separators=(",", ":")) + "\n")
                f.flush()
                print(y, flush=True)
    finally:
        e.quit()


if __name__ == "__main__":
    run()
