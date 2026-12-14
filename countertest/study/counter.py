"""Compare simple tactical choices on a frozen set of public-game chess exercises."""

import sys, os, json, collections, hashlib, itertools, statistics, random
from pathlib import Path

HERE = Path(__file__).resolve().parent
import chess

M = chess.Move.from_uci
V = [0, 1, 3, 3, 5, 9, 100]


def save(f, x):
    (HERE / f).write_text(json.dumps(x, indent=1) + "\n")


def save_lines(f, rows):
    (HERE / f).write_text("".join(json.dumps(x, separators=(",", ":")) + "\n" for x in rows))


def read_lines(f):
    return [json.loads(s) for s in (HERE / f).read_text().splitlines() if s.strip()]


def complete():
    yield from read_lines("cases.jsonl")


def push(b, m):
    if type(m) == str:
        m = M(m)
    c = b.copy(stack=False)
    c.push(m)
    return c


def shape(b, m):
    if type(m) == str:
        m = M(m)
    if m not in b.legal_moves:
        return
    return (b.piece_type_at(m.from_square), b.piece_type_at(m.to_square), b.is_en_passant(m))


def immediate(b, m):
    return (1 if b.is_en_passant(m) else V[b.piece_type_at(m.to_square) or 0]) + (
        V[m.promotion] - 1 if m.promotion else 0
    )


def take_net(b, m):
    gain = immediate(b, m)
    d = push(b, m)
    recaps = d.generate_legal_captures(to_mask=chess.BB_SQUARES[m.to_square])
    return gain - max((immediate(d, w) for w in recaps), default=0)


def punish(b, with_mate=True):
    # positive score = available material, allowing a direct legal recapture.
    vals = {}
    for m in b.generate_legal_captures():
        vals[m.uci()] = take_net(b, m)
    if with_mate:
        for m in b.legal_moves:
            if b.gives_check(m) and push(b, m).is_checkmate():
                vals[m.uci()] = 100
    return vals


def best(vals, default=0):
    return max([default, *vals.values()])


def null_for(b):
    c = b.copy(stack=False)
    c.push(chess.Move.null())
    return c


def half(x, y):
    return 0.5 if x == y else float(x > y)


def score_pair(p, q, u):
    q = M(q)
    u = M(u)
    b = push(p, q)
    c = push(b, u)
    assert b.is_legal(u)
    before = punish(null_for(b))
    after = punish(c)

    def val(m):
        return b.piece_type_at(m.to_square) or 0

    def threat_attack(j):
        return b.is_attacked_by(p.turn, j)

    return dict(
        forcing=(int(p.gives_check(q)), int(p.is_capture(q)), immediate(p, q)),
        now_attacks_target=threat_attack(u.to_square),
        moved_attacks_target=u.to_square in b.attacks(q.to_square),
        attacks_start=threat_attack(u.from_square),
        any_piece_attacked=sum(
            threat_attack(j)
            for j, k in b.piece_map().items()
            if k.color == b.turn and k.piece_type in [2, 3, 4, 5]
        ),
        moved_piece_attacks=sum(
            j in b.attacks(q.to_square)
            for j, k in b.piece_map().items()
            if k.color == b.turn and k.piece_type in [2, 3, 4, 5]
        ),
        moved_attacks_or_target=any(
            j in b.attacks(q.to_square)
            for j, k in b.piece_map().items()
            if k.color == b.turn and k.piece_type in [2, 3, 4, 5]
        )
        or u.to_square in b.attacks(q.to_square),
        pre_net=best(before),
        post_net=best(after),
        post_gross=max([0] + [immediate(c, m) for m in c.generate_legal_captures()]),
        pre_or_post=max(best(before), best(after)),
        net_gain=best(after) - immediate(b, u),
        after=after,
    )


def pairdata(x, second=False):
    p = chess.Board(x["fen"])
    keep, stop = (x["stop"], x["keep"]) if second else (x["keep"], x["stop"])
    u = x["double"]["second"] if second else x["plan"]
    r = x["double"]["cells"]["keep"]["wrong"]["pv"][0] if second else x["reply"]
    a, b = score_pair(p, stop, u), score_pair(p, keep, u)
    vals = a.pop("after")
    b.pop("after")
    scores = {k: half(a[k], b[k]) for k in a}
    if not second:
        scores.update(
            human_plan=half(x["prior"]["keep"]["p"], x["prior"]["stop"]["p"]),
            human_defense=half(x["prior"]["counterfactual"]["p"], x["prior"]["actual"]["p"])
            if x["kind"] == "real_ok"
            else half(x["prior"]["actual"]["p"], x["prior"]["counterfactual"]["p"]),
            unseen_move=float(x["kind"] == "real_ok"),
            blind_engine_child=half(x["deep"]["ideal"]["cp"], x["deep"]["repair"]["cp"]),
        )
    top = [m for m, v in vals.items() if v == best(vals) and v > 0]
    scores["post_net_and_refutation"] = scores["post_net"] * ((r in top) / len(top) if top else 0)
    return scores, dict(a=a, b=b, tied=top)


def summarize(rows):
    if not rows:
        return {}
    return {
        k: dict(
            expected=round(sum(r[k] for r in rows), 3),
            n=len(rows),
            correct=sum(r[k] == 1 for r in rows),
            ties=sum(r[k] == 0.5 for r in rows),
            miss=sum(r[k] == 0 for r in rows),
        )
        for k in rows[0]
    }


def pairaudit():
    allrows = list(complete())
    out = {}
    raw_results = []
    double = []
    for x in allrows:
        scores, detail = pairdata(x)
        sec, alt = pairdata(x, True) if x.get("double") else (None, None)
        raw_results.append(dict(id=x["id"], main=scores, alt=sec, detail=detail, reverse=alt))
        if sec:
            # Two alternative moves and two pre-moves. Choose tighter matching by summing rewards on the two punishment cells.
            swap = {
                k: half(detail["a"][k] + alt["a"][k], detail["b"][k] + alt["b"][k])
                for k in (
                    "post_net",
                    "post_gross",
                    "now_attacks_target",
                    "moved_attacks_target",
                    "net_gain",
                )
            }
            double.append(
                dict(
                    id=x["id"],
                    first=scores,
                    second=sec,
                    assignment=swap,
                    direct=x["double"]["direct"],
                )
            )
    for group, fn in [
        ("overall", lambda x: True),
        ("ordinary", lambda x: x["typ"] == "ordinary"),
        ("correction", lambda x: x["typ"] == "correction"),
        ("real_bad", lambda x: x["kind"] == "real_bad"),
        ("real_ok", lambda x: x["kind"] == "real_ok"),
    ]:
        inds = [i for i, x in enumerate(allrows) if fn(x)]
        out[group] = summarize([raw_results[i]["main"] for i in inds])
    for group, fn in [
        ("all", lambda x: True),
        ("direct_both", lambda x: x["direct"]),
        ("direct_one", lambda x: not x["direct"]),
    ]:
        out["double_" + group] = {
            k: summarize([d[k] for d in double if fn(d)]) for k in ("first", "second", "assignment")
        }
    save("pair_summary.json", out)
    save_lines("pair_scores.jsonl", raw_results)
    for group in ["overall", "ordinary", "correction", "real_bad"]:
        print(group, {k: (z["expected"], z["n"]) for k, z in out[group].items()})
    for k, z in out["double_all"].items():
        print("double", k, {w: (z[w]["expected"], z[w]["n"]) for w in z})
    return out


if __name__ == "__main__":
    pairaudit()
