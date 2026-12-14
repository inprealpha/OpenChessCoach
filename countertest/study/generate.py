"""Generate candidate answers with no access to teacher answers, engine scores or Maia priors.
The only assignment inputs are the parent board, attempted move and its capture class.
"""

from counter import *


def rank_seed(p, u, q):
    return hashlib.sha256((p.fen() + u + q).encode()).hexdigest()


def options(p, u, goal):
    m = M(u)
    out = []
    for candidate in sorted(p.legal_moves, key=lambda z: z.uci()):
        q = candidate.uci()
        b = push(p, candidate)
        z = shape(b, m)
        loss = best(punish(b)) - immediate(p, candidate)
        row = dict(
            q=q,
            seed=rank_seed(p, u, q),
            loss=loss,
            checking=p.gives_check(candidate),
            shape=(z == goal),
            denies=z is None,
            plan_check=False,
        )
        if z:
            c = push(b, m)
            vals = punish(c)
            highest = best(vals)
            r = sorted(
                (w for w, v in vals.items() if v == highest), key=lambda w: rank_seed(p, u, q + w)
            )
            row.update(
                gain=highest - immediate(b, m),
                r=r[0] if r else None,
                raw=highest,
                plan_check=b.gives_check(m),
                captures=immediate(b, m),
            )
        out.append(row)
    return out


def select(menu):
    valid = [a for a in menu if a["shape"]]
    attack = [a for a in valid if a["gain"] >= 2 and a["r"]]
    viable = [a for a in attack if a["loss"] <= 0]
    deny = [a for a in menu if a["denies"]]
    lower = lambda a: (a["loss"], a["seed"])
    return {
        "random": min(menu, key=lambda a: a["seed"])["q"],
        "material_blind": min(menu, key=lower)["q"],
        "legal_denial": min(deny, key=lower)["q"] if deny else None,
        "max_gain": min(valid, key=lambda a: (-a["gain"], a["seed"]))["q"],
        "max_gain_safe": min(
            attack or valid,
            key=lambda a: (a["loss"] > 0, -a["gain"], -a.get("raw", 0), a["loss"], a["seed"]),
        )["q"],
        "min_loss": min(attack or valid, key=lower)["q"],
        "viable": [a["q"] for a in viable],
        "threats": [a["q"] for a in attack],
    }


def run():
    rows = []
    for x in complete():
        p = chess.Board(x["fen"])
        u = x["plan"]
        goal = shape(push(p, x["keep"]), u)
        menu = options(p, u, goal)
        choices = select(menu)
        assert x["stop"] in choices["threats"]
        rows.append(
            dict(
                id=x["id"],
                menu=[{k: v for k, v in m.items() if k != "seed"} for m in menu],
                choices=choices,
            )
        )
    save_lines("menu.jsonl", rows)
    print("episodes", len(rows))
    for role in ("viable", "threats"):
        sz = [len(r["choices"][role]) for r in rows]
        print(role, sum(sz), statistics.median(sz), collections.Counter(sz))
    for name in [
        "random",
        "material_blind",
        "legal_denial",
        "max_gain",
        "max_gain_safe",
        "min_loss",
    ]:
        print(
            name,
            "exact",
            sum(x["stop"] == row["choices"][name] for x, row in zip(complete(), rows)),
        )


if __name__ == "__main__":
    run()
