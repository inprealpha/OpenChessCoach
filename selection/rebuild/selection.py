"""Independent, stdlib reimplementation of the frozen selectors and eligibility."""

import json
import math
from collections import Counter, defaultdict
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

SOUND = {"Best", "Good"}
SEVERE = {"Mistake", "Blunder"}


def rows(path):
    with Path(path).open() as f:
        return [json.loads(line) for line in f if line.strip()]


def cp(s):
    if "cp" in s:
        return s["cp"]
    m = s["mate"]
    return (21 - min(abs(m), 10)) * 100 * (1 if m > 0 else -1)


def wc(c):
    return math.tanh(0.00368208 * min(1000, max(-1000, c)) / 2)


def evaluate(best, played, top=False, still_mates=False):
    loss = 0 if top else max(0, (wc(best) - wc(played)) / 2)
    severe = loss >= 0.10 or (not top and not still_mates and best - played >= 300)
    return (severe or loss >= 0.05, severe, loss)


def valid_grade(m):
    best = m["candidates"][0]
    take = m["playedScore"]
    top = best["uci"] == m["uci"] or m["san"].endswith("#")
    e, s, h = evaluate(cp(best["score"]), cp(take), top, take.get("mate", 0) > 0)
    assert e == (m["grade"] not in SOUND) and s == (m["grade"] in SEVERE)
    assert abs(h - m["winLoss"] / 2) < 1e-10
    return e, s, h


def predictions(pool, q):
    """Only engine candidates and the prefix forecast, with no recorded move."""
    top = cp(pool[0]["score"])
    assert abs(wc(top) - q["before"]) < 1e-12
    assert len(pool) == len(q["cover"])
    n = len(pool)
    listed, cost, bad, severe, largest = 0, 0, 0, 0, 0
    for j, (c, p) in enumerate(zip(pool, q["cover"], strict=True)):
        score = c["score"]
        best = j == 0 or c["san"].endswith("#")
        err, sev, loss = evaluate(top, cp(score), best, score.get("mate", 0) > 0)
        listed += p * err
        severe += p * sev
        largest = max(largest, p * sev)
        bad += err
        cost += p * loss
    assert n - bad == q["sound"]
    assert abs(q["risk"] - q["unknown"] - listed) < 1e-12
    return dict(
        model=q["risk"],
        flat=q.get("flat"),
        listed=listed,
        severe=severe,
        largest=largest,
        cost=cost,
        missing=q["unknown"],
        disagreement=int(q["disagree"]),
        notBest=q["best"],
        width=1 - q["sound"] / 5,
        ratio=1 - q["sound"] / q["n"],
        gap=q["gap"],
        legal=q["n"],
        uncertainty=1 - q["natural"],
    )


@dataclass
class Turn:
    player: int
    game: int
    ply: int
    key: str
    topic: str
    cue: str
    clean: bool
    own_new: bool
    unseen: bool
    v: dict
    label: tuple
    extra: dict
    ref: tuple | None = None

    @property
    def allowed(self):
        return bool(self.v) and self.clean

    @property
    def test(self):
        return self.player >= 16 and self.game >= 8 and self.own_new and bool(self.v)


def key(fen):
    return " ".join(fen.split()[:4])


def load_games(folder, repeat):
    label = "" if repeat else "fresh-"
    meta = json.loads((folder / ("sample.json" if repeat else "fresh.json")).read_text())
    reviews = rows(folder / (label + "grades.jsonl"))
    priors = rows(folder / (label + "prior.jsonl"))
    assert len(reviews) == len(priors) == len(meta) == (576 if repeat else 256)
    for g, r in zip(meta, reviews, strict=True):
        for k in ("player", "game", "side", "rating", "opponentRating", "band"):
            assert g[k] == r[k]
        assert len(g["moves"].split()) == len(r["moves"])
        g["moves"] = r["moves"]
    return meta, priors


def turns(games, priors):
    seen_own, seen_any = defaultdict(set), defaultdict(set)
    by_game = []
    for g, prior in zip(games, priors, strict=True):
        p, j = g["player"], g["game"]
        assert (p, j) == (prior["player"], prior["game"])
        mov = g["moves"]
        inside = Counter()
        answer = []
        for i, m in enumerate(mov):
            k = key(m["fenBefore"])
            inside[k] += 1
            if inside[k] >= 5:
                break
            if m["side"] != g["side"]:
                continue
            ply = i + 1
            assert m["ply"] == ply and int(m["fenBefore"].split()[4]) < 100
            q = prior["features"][str(ply)]
            cue = "check" if q["check"] else "capture" if i and "x" in mov[i - 1]["san"] else "other"
            topic = "opening" if cue == "other" and ply <= 20 else cue
            clean = 9 <= ply <= 160 and inside[k] == 1 and q["n"] >= 2
            assert ("risk" in q) == (q["n"] >= 2 and abs(q["before"]) < 0.90)
            pool = m["candidates"]
            extra = {}
            v = {}
            if "risk" in q:
                assert len(pool) >= 2
                v = predictions(pool, q)
                v["cue"] = int(cue != "other")
                extra = dict(
                    covered=any(c["uci"] == m["uci"] for c in pool),
                    maiaTop=m["uci"] == q["top"],
                    stockfishTop=m["uci"] == pool[0]["uci"],
                    reply=ply < len(mov),
                    best=cp(pool[0]["score"]),
                )
                if ply < len(mov):
                    reply = mov[ply]
                    before = wc(cp(pool[0]["score"]))
                    after = -wc(cp(reply["playedScore"]))
                    extra.update(
                        recovered=after >= before - 0.05,
                        full=after >= before,
                        reply_severe=reply["grade"] in SEVERE,
                    )
            answer.append(
                Turn(
                    p,
                    j,
                    ply,
                    k,
                    topic,
                    cue,
                    clean,
                    k not in seen_own[p],
                    k not in seen_any[p],
                    v,
                    valid_grade(m),
                    extra,
                )
            )
            seen_own[p].add(k)
        seen_any[p].update(inside)
        if mov:
            seen_any[p].add(key(mov[-1]["fenAfter"]))
        by_game.append(answer)
    return by_game


def shortlist(options, field="listed", cap=4, old=False):
    def rank(x):
        v = x.v
        return (-v["width"], -v["gap"], x.ply) if old else (-v["ratio"], x.ply)

    if not options:
        return None
    return max(sorted(options, key=rank)[:cap], key=lambda x: x.v[field])


def after_capture(options):
    if not options:
        return None
    return next((a for a in options if a.cue == "capture"), options[len(options) // 2])


def fixed(i, observed):
    """Frozen one-per-game procedures. No labels enter these choices."""
    pool = [x for x in observed if x.allowed]
    roll = sha256(("occ-fresh-uniform-1|" + str(i)).encode()).digest()
    uniform = int.from_bytes(roll[:4], "big") * len(pool) // 2**32
    result = dict(
        unreviewed=after_capture([x for x in observed if x.clean]),
        capture=after_capture(pool),
        first=pool[0] if pool else None,
        uniform=pool[uniform] if pool else None,
        width=shortlist(pool, old=True, cap=1),
        oldWarm=shortlist(pool, old=True),
        cheap=shortlist(pool, cap=1),
        warm=shortlist(pool),
        two=shortlist(pool, cap=2),
        loss=shortlist(pool, "cost"),
    )
    return {k: x.ply if x else None for k, x in result.items()}


def additional(observed, rate):
    """Exploratory. The hindsight comparator explicitly looks at outcomes."""
    pool = [x for x in observed if x.allowed]
    return dict(
        inclusive=shortlist(pool, "model").ply,
        blend=max(
            sorted(pool, key=lambda x: (-x.v["ratio"], x.ply))[:4],
            key=lambda x: x.v["listed"] + rate * x.v["missing"],
        ).ply,
        full=shortlist(pool, cap=len(pool)).ply,
        hindsight=max(pool, key=lambda x: x.label[2]).ply,
    )


def horizon(games):
    """Historical D10 trigger rule. Hash one control of each type per pair of games."""
    selected, other = [], {"flip": [], "rest": []}
    n, listed = 0, 0
    for j, g in enumerate(games):
        if g["player"] < 16:
            continue
        mov = g["moves"]
        for i, m in enumerate(mov[:-1]):
            pool = m["candidates"]
            if not (9 <= i + 1 <= 160 and m["side"] == g["side"] and len(pool) >= 2):
                continue
            best = cp(pool[0]["score"])
            if abs(wc(best)) >= 0.90:
                continue
            n += 1
            if not any(c["uci"] == m["uci"] for c in pool):
                continue
            listed += 1
            response = mov[i + 1]["candidates"][0]["score"]
            played = m["playedScore"]
            trigger = (
                abs(wc(cp(played)) + wc(cp(response))) >= 0.20
                or response.get("mate", 0) > 0
                and played.get("mate", 0) >= 0
            )
            alt = evaluate(best, -cp(response), False, response.get("mate", 0) < 0)[0]
            group = "trigger" if trigger else "flip" if alt != (m["grade"] not in SOUND) else "rest"
            r = dict(
                id=f"{j}-{i}", j=j, i=i, group=group, f=m["fenBefore"], t=m["fenAfter"], u=m["uci"]
            )
            (selected if trigger else other[group]).append(r)
    for group in other.values():
        seen = set()
        for r in sorted(
            group, key=lambda x: sha256(("OpenChessCoach-v1:" + x["id"]).encode()).digest()
        ):
            if r["j"] // 2 not in seen:
                seen.add(r["j"] // 2)
                selected.append(r)
    return selected, dict(
        candidates=n, listed=listed, sampled=dict(Counter(x["group"] for x in selected))
    )
