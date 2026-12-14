"""Human moves, distinct from hidden-process simulations. No private data or generated labels."""

import json, math, random
from statistics import mean
from positions import ROOT


def clip(p):
    return max(1e-6, min(1 - 1e-6, p))


def logit(p):
    p = clip(p)
    return math.log(p / (1 - p))


def inverse(z):
    return 1 / (1 + math.exp(-z))


def calibrate(rows):
    # Two-parameter Newton fit. Weak ridge penalty around the identity calibrator.
    a, b = 0.0, 1.0
    for _ in range(16):
        ga, gb, haa, hab, hbb = -4 * a, 4 * (1 - b), 4.0, 0.0, 4.0
        for r in rows:
            x = logit(r["p"])
            p = inverse(a + b * x)
            v = p * (1 - p)
            ga += r["y"] - p
            gb += x * (r["y"] - p)
            haa += v
            hab += v * x
            hbb += v * x * x
        det = haa * hbb - hab * hab
        a, b = a + (ga * hbb - gb * hab) / det, b + (gb * haa - ga * hab) / det
    return a, b


def offset(rows, a, b, penalty):
    delta = 0.0
    for _ in range(8):
        g, h = -penalty * delta, penalty
        for r in rows:
            p = inverse(a + b * logit(r["p"]) + delta)
            g += r["y"] - p
            h += p * (1 - p)
        delta += g / h
    return delta


def distance(r, t):
    return (
        int(r["check"] != t["check"])
        + int(r["role"] != t["role"])
        + 0.5 * abs(r["count"] - t["count"])
        + 0.5 * abs(r["phase"] - t["phase"])
        + abs(logit(r["p"]) - logit(t["p"]))
    )


def scores(p, y):
    return (p - y) ** 2, -math.log(clip(p if y else 1 - p))


def summary(rows):
    return {
        name: {
            "brier": round(mean(r[name][0] for r in rows), 6),
            "log": round(mean(r[name][1] for r in rows), 6),
        }
        for name in rows[0]
    }


def interval(deltas, iterations=2000):
    r = random.Random(213)
    values = sorted(sum(r.choices(deltas, k=len(deltas))) / len(deltas) for _ in range(iterations))
    return [
        round(v, 6)
        for v in (mean(deltas), values[int(iterations * 0.025)], values[int(iterations * 0.975)])
    ]


def evaluate():
    data = json.loads((ROOT / "forecasts.json").read_text())
    rows = data["responses"]
    assert len(set(r["game"] for r in rows)) == len(rows)
    people = sorted(set(r["player"] for r in rows))
    train = [r for r in rows if r["split"] == "train"]
    base = mean(r["y"] for r in train)
    combined, details = [], {}
    for name in people:
        own = [r for r in train if r["player"] == name]
        other = [r for r in train if r["player"] != name]
        test = [r for r in rows if r["player"] == name and r["split"] == "test"]
        assert own and test and all(r["split"] in ("train", "test") for r in rows)
        a, b = calibrate(other)
        delta = offset(own, a, b, 12.0)
        personal = (sum(r["y"] for r in own) + 16 * base) / (len(own) + 16)
        samples = []
        for row in test:
            z = a + b * logit(row["p"])
            neighbors = sorted(own, key=lambda r: distance(r, row))[:16]
            local = offset(neighbors, a, b, 4.0)
            forecasts = dict(
                rate=base,
                personal_rate=personal,
                maia=row["p"],
                pooled=inverse(z),
                personal=inverse(z + delta),
                retrieval=inverse(z + local),
            )
            samples.append({m: scores(p, row["y"]) for m, p in forecasts.items()})
        combined += samples
        details[name] = dict(
            train=len(own),
            test=len(test),
            delta_logit=round(delta, 4),
            delta_brier=round(mean(r["personal"][0] - r["pooled"][0] for r in samples), 6),
        )
    difference = lambda x, y: interval([r[x][0] - r[y][0] for r in combined])
    return dict(
        train=len(train),
        test=len(combined),
        twins=data["twins"],
        scores=summary(combined),
        personal_minus_pooled=difference("personal", "pooled"),
        retrieval_minus_pooled=difference("retrieval", "pooled"),
        pooled_minus_maia=difference("pooled", "maia"),
        groups=details,
    )


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
