from evaluate import *


def san(b, path):
    return b.variation_san([M(m) for m in path])


def examples(nodes=350000):
    xs = {x["id"]: x for x in complete()}
    picks = {
        "ordinary/20/7/9": {
            "c8g4": ["g4d1", "d8g5"],
            "f8e7": ["e7g5"],
            "c6a5": ["d8g5", "a5c4"],
            "g8f6": [],
        },
        "ordinary/24/2/42": {"d2g5": ["g5d8"], "g4d1": ["d1c2"]},
        "ordinary/24/1/11": {"e5d4": None, "d7d5": ["d5c4"]},
        "ordinary/29/8/19": {"b7b5": ["b5c4"]},
        "ordinary/39/1/38": {"c2c4": ["d2b2"]},
    }
    e = engine()
    try:
        with (HERE / "examples.jsonl").open("w") as f:
            for id, choices in picks.items():
                x = xs[id]
                p = chess.Board(x["fen"])
                u = x["plan"]

                def query(b, roots=None):
                    a = ev(e, b, nodes, roots)
                    a["san"] = san(b, a["pv"])
                    return a

                root = query(p)
                res = dict(id=id, fen=x["fen"], u=u, root=root, options={})
                for q, rs in choices.items():
                    b = push(p, q)
                    z = res["options"][q] = dict(
                        candidate=query(p, [q]), repair=query(b), replies={}
                    )
                    z["regret"] = root["cp"] - z["candidate"]["cp"]
                    if rs is None:
                        assert not shape(b, u)
                        z["denies"] = True
                        continue
                    assert shape(b, u) == shape(push(p, x["keep"]), u)
                    c = push(b, u)
                    z["line"] = san(p, [q, u])
                    z["punish"] = query(c)
                    for r in rs:
                        assert c.is_legal(M(r))
                        rr = query(c, [r])
                        z["replies"][r] = rr
                f.write(json.dumps(res, separators=(",", ":")) + "\n")
                f.flush()
                print(
                    id,
                    root["cp"],
                    [
                        (
                            q,
                            z["regret"],
                            z["repair"]["cp"],
                            [(r, a["cp"]) for r, a in z["replies"].items()],
                        )
                        for q, z in res["options"].items()
                    ],
                    flush=True,
                )
    finally:
        e.quit()


if __name__ == "__main__":
    examples()
