"""Replay legal variations, recompute short-trial credit, and check the published totals."""

from trial import *
import proof


def play(b, pv):
    c = b.copy(stack=False)
    for m in pv:
        assert c.is_legal(M(m)), (c.fen(), m)
        c.push(M(m))
    return c


def load(f):
    return json.loads((HERE / f).read_text())


def audit():
    source = list(complete())
    assert len(source) == 312
    pairs = load("pair_summary.json")["overall"]["post_net"]
    assert (pairs["correct"], pairs["ties"], pairs["miss"]) == (311, 1, 0)
    assert len({(x["player"], x["game"]) for x in source}) == 268
    assert len({x["fen"] for x in source}) == 306
    menus = read_lines("menu.jsonl")
    assert sum(len(m["menu"]) for m in menus) == 10014
    for x, m, g in zip(source, menus, read_lines("graded.jsonl"), strict=True):
        assert x["id"] == g["id"] == m["id"]
        p = chess.Board(x["fen"])
        assert {q.uci() for q in p.legal_moves} == {a["q"] for a in m["menu"]}
        for a in g["answers"].values():
            b = play(p, [a["q"]])
            if "bestb" in a:
                play(b, a["bestb"]["pv"])
            if "bestc" in a:
                c = play(b, [x["plan"]])
                play(c, a["bestc"]["pv"])
                if "rs" in a:
                    play(c, a["rs"]["pv"])
                    assert a["rs"]["pv"][0] == a["r"]
                    assert (
                        accepted(
                            x["deep"]["base"]["cp"], a["qs"]["cp"], a["bestb"]["cp"], a["rs"]["cp"]
                        )
                        == a["passes"]
                    )
        play(p, [x["stop"], x["plan"], x["reply"]])
        play(p, [x["keep"], x["plan"]])
    assert [
        load("open_summary.json")["overall"][k]["accepted"]
        for k in ("maia_blind", "engine_blind", "max_gain_safe", "screened_engine")
    ] == [89, 138, 246, 299]
    assert load("symmetric_summary.json")["all"]["valid_150k"] == 44
    assert load("verified_duels_summary.json")["all"]["restricted"]["both"] == 26
    assert proof.audit() == load("proof.json")
    assert len(load("evasions.json")) == 6
    short = read_lines("trial_screen.jsonl")
    deep = read_lines("trial_deep.jsonl")
    assert len(short) == 287 and len(deep) == 118
    all_checks = load("checks.json")["checks"]
    assert len(all_checks) == 8
    contrast = {a["id"]: a for a in read_lines("contrast_examples.jsonl")}
    out = {}
    for x, label, b, rows in groups():
        assert {a["m"] for a in rows} == {m.uci() for m in b.legal_moves}
        high = [a for a in deep if a["id"] == x["id"] and a["label"] == label]
        for a in rows + high:
            assert a["m"] == a["result"]["pv"][0] and b.san(M(a["m"])) == a["move"]
            play(b, a["result"]["pv"])
        scores = {a["move"]: a["result"]["cp"] for a in high}
        if x["id"] == TARGETS[0] and label == "reverse_reply":
            scores.update({k: v["cp"] for k, v in all_checks.items()})
        z = contrast[x["id"]]
        d = out.setdefault(x["id"], {})
        if label == "root":
            ceiling = z["root"]["cp"]
            d[label] = {
                "best": ceiling,
                "eligible": {m: s for m, s in scores.items() if ceiling - s <= 135},
            }
            continue
        branch = z["branches"]["stop" if label.startswith("forward") else "keep"]
        best = branch["best"]["cp"]
        target = branch["wrong"]["cp"]
        if label.endswith("reply"):
            passes = lambda v: v >= -90 and best + v >= 170 and target - v <= 90
        else:
            passes = lambda v: v >= -170 and best - v <= 90
        # Every potential pass at the lower budget received a deeper check.
        assert all(a["move"] in scores for a in rows if passes(a["result"]["cp"]))
        results = {m: s for m, s in sorted(scores.items(), key=lambda t: -t[1]) if passes(s)}
        d[label] = dict(legal_count=len(rows), deep_count=len(scores), passes=results)
    rootcase = out[TARGETS[0]]
    assert [len(rootcase[k]["passes"]) for k in ("forward_repair", "reverse_repair")] == [7, 3]
    assert [len(out[TARGETS[1]][k]["passes"]) for k in ("forward_repair", "reverse_repair")] == [
        26,
        27,
    ]
    assert set(rootcase["forward_reply"]["passes"]) == {"Rxd8"}
    assert set(rootcase["reverse_reply"]["passes"]) == {"Nc3+"}
    assert all(
        len(v[k]["passes"]) == 1 for v in out.values() for k in ["forward_reply", "reverse_reply"]
    )
    save("trial_summary.json", out)
    print(
        "Verified all 312 records, 10,014 legal first moves, 287 trial searches and both solution trees."
    )


if __name__ == "__main__":
    audit()
