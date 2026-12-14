"""Score all material-screened answers without requiring a match to any supplied solution.
SF 17.1 defaults, Threads 1, Hash 16 MB, clear before every search.
"""

from counter import *
import chess.engine, time

SF = os.getenv("STOCKFISH", "stockfish")


def engine():
    e = chess.engine.SimpleEngine.popen_uci(SF)
    e.configure({"Threads": 1, "Hash": 16})
    return e


def ev(e, b, nodes=50000, roots=None):
    if b.is_game_over():
        return {"cp": -10000 if b.is_checkmate() else 0, "pv": []}
    e.configure({"Clear Hash": None})
    restrict = {"root_moves": [M(m) for m in roots]} if roots else {}
    s = e.analyse(b, chess.engine.Limit(nodes=nodes), **restrict)
    return {
        "cp": s["score"].pov(b.turn).score(mate_score=10000),
        "pv": [m.uci() for m in s.get("pv", [])][:6],
        "nodes": s["nodes"],
    }


def compact(s):
    return dict(cp=s["cp"], pv=s.get("pv", [])[:6], nodes=s.get("nodes"))


def admissible(t):
    return t["shape"] and t["gain"] >= 2 and t["r"]


def accepted(root, qscore, bestcp, reply):
    return root - qscore <= 135 and bestcp >= -180 and reply >= -90 and bestcp + reply >= 170


def probe(e, x, row, trialnodes=2500):
    p = chess.Board(x["fen"])
    u = x["plan"]
    d = x["deep"]
    routes = row["choices"]
    threats = routes["threats"]
    if len(threats) == 1:
        solution = threats[0]
    else:
        solution = ev(e, p, trialnodes, sorted(threats))["pv"][0]
    routes["screened_engine"] = solution
    routes["engine_blind"] = d["base"]["pv"][0]
    routes["maia_blind"] = x["maia"]["first"]
    routes["maia_legal"] = x["maia"]["q"]
    routes["canonical"] = x["stop"]
    answers = {}
    for opt in row["menu"]:
        q = opt["q"]
        selected = [
            routes[k]
            for k in (
                "engine_blind",
                "maia_blind",
                "screened_engine",
                "max_gain_safe",
                "canonical",
                "legal_denial",
            )
        ]
        if q not in selected:
            continue
        b = push(p, q)
        record = dict(
            q=q,
            shape=opt["shape"],
            denies=opt["denies"],
            material=bool(admissible(opt)),
            r=opt.get("r"),
        )
        answers[q] = record
        if q == x["other"]:
            qs = compact(d["other"])
        elif q == routes["engine_blind"]:
            qs = compact(d["base"])
        else:
            qs = ev(e, p, 50000, [q])
        record["qs"] = qs
        root = d["base"]["cp"]
        record["sound"] = root - qs["cp"] <= 135
        if not record["sound"] or not opt["shape"]:
            continue
        if q in (x["stop"], x["keep"]):
            bestb = compact(d["repair"] if q == x["stop"] else d["ideal"])
        else:
            bestb = ev(e, b)
        record["bestb"] = bestb
        if bestb["cp"] < -180:
            continue
        c = push(b, u)
        bestc = (
            compact(d["bad"] if q == x["stop"] else d["good"])
            if q in (x["stop"], x["keep"])
            else ev(e, c)
        )
        record["bestc"] = bestc
        record["works"] = accepted(root, qs["cp"], bestb["cp"], bestc["cp"])
        if admissible(opt):
            rs = bestc if bestc["pv"][:1] == [opt["r"]] else ev(e, c, 50000, [opt["r"]])
            record["rs"] = rs
            record["passes"] = accepted(root, qs["cp"], bestb["cp"], rs["cp"])
        answers[q] = record
    return dict(id=x["id"], choices=routes, answers=answers)


def test():
    e = engine()
    try:
        print(e.id)
        x = next(complete())
        p = chess.Board(x["fen"])
        t = time.monotonic()
        z = ev(e, p)
        print(z, compact(x["deep"]["base"]), time.monotonic() - t)
        assert z == compact(x["deep"]["base"])
    finally:
        e.quit()


def run():
    out = HERE / "graded.jsonl"
    e = engine()
    n = len(read_lines(out)) if out.exists() else 0
    t = time.monotonic()
    try:
        with out.open("a") as f:
            for i, (x, row) in enumerate(zip(complete(), read_lines("menu.jsonl"), strict=True)):
                if i < n:
                    continue
                assert row["id"] == x["id"]
                y = probe(e, x, row)
                f.write(json.dumps(y, separators=(",", ":")) + "\n")
                f.flush()
                if (i + 1) % 10 == 0:
                    print("graded", i + 1, round(time.monotonic() - t, 1), flush=True)
    finally:
        e.quit()


if __name__ == "__main__":
    if "test" in sys.argv:
        test()
    else:
        run()
