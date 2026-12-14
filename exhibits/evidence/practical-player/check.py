"""Recompute the personal-history tests using only the Python standard library."""

from pathlib import Path
import gzip
import json
import math
import random
import statistics as st

ROOT = Path(__file__).resolve().parent
TASKS = ("moved", "severe", "wrong", "directional")
FILTERS = ("all", "clean", "new_opening")


def observations(rows, task, scope="all"):
    for moved, severe, direction, clean, novel, zm, zs, zw in rows:
        if (scope == "clean" and not clean) or (scope == "new_opening" and not novel):
            continue
        if task == "moved":
            yield moved, zm, 1
        elif task == "severe":
            yield severe, zs, 1
        elif direction:
            wrong = int(moved != int(direction > 0))
            yield wrong, zw, -direction if task == "directional" else 1


def probability(z):
    return 1 / (1 + math.exp(-z))


def intercept(rows, task, sd):
    # Maximize a penalized likelihood with each contextual forecast as an offset.
    points = list(observations(rows, "moved" if task == "directional" else task))
    effect = 0.0
    for i in range(15):
        score, information = -effect / sd**2, 1 / sd**2
        for y, z, _ in points:
            p = probability(z + effect)
            score += y - p
            information += p * (1 - p)
        effect += score / information
        if abs(score / information) < 1e-10:
            break
    return effect


def scores(points, effect):
    logloss = brier = 0.0
    for y, z, sign in points:
        a = z + sign * effect
        logloss += math.log1p(math.exp(a)) - y * a
        brier += (probability(a) - y) ** 2
    return logloss / len(points), brier / len(points)


def ci(values, reps=5000):
    rng = random.Random(7305)
    n = len(values)
    out = sorted(sum(rng.choices(values, k=n)) / n for _ in range(reps))
    return [out[int(reps * 0.025)], out[int(reps * 0.975)]]


def clustered_ci(groups, reps):
    # Players in a neighborhood also provide one another's placebo histories.
    rng = random.Random(7305)
    groups = [(sum(g), len(g)) for g in groups if g]
    means = []
    for _ in range(reps):
        draw = rng.choices(groups, k=len(groups))
        means.append(sum(s for s, n in draw) / sum(n for s, n in draw))
    means.sort()
    return [means[int(reps * 0.025)], means[int(reps * 0.975)]]


def explain(blocks, task, scope="all", sd=0.35, reps=5000):
    before, after, b0, b1, gains, sham, identity, residual, hits = (
        [] for _ in range(9)
    )
    count = positive = picked = replaced = picks_before = picks_after = 0
    comparison_groups = []
    for group in blocks:
        comparison_groups.append([])
        effects = [intercept(early, task, sd) for early, later in group]
        for i, (early, later) in enumerate(group):
            points = list(observations(later, task, scope))
            if not points:
                continue
            effect = effects[i]
            count += len(points)
            positive += sum(y for y, z, sign in points)
            a, b = scores(points, 0)
            c, d = scores(points, effect)
            shu = st.fmean(
                scores(points, h)[0] for j, h in enumerate(effects) if j != i
            )
            before.append(a)
            after.append(c)
            b0.append(b)
            b1.append(d)
            gains.append(a - c)
            sham.append(a - shu)
            identity.append(shu - c)
            comparison_groups[-1].append(shu - c)
            residual.append(
                effect * st.fmean(s * (y - probability(z)) for y, z, s in points)
            )
            if task == "directional":
                lead = max(range(len(points)), key=lambda k: points[k][1])
                new = max(
                    range(len(points)),
                    key=lambda k: points[k][1] + points[k][2] * effect,
                )
                picked += 1
                replaced += lead != new
                picks_before += points[lead][0]
                picks_after += points[new][0]
                hits.append(points[new][0] - points[lead][0])
    result = dict(
        players=len(before),
        n=count,
        positive=positive,
        context=st.fmean(before),
        history=st.fmean(after),
        gain=st.fmean(gains),
        context_brier=st.fmean(b0),
        history_brier=st.fmean(b1),
        brier_gain=st.fmean(b0) - st.fmean(b1),
        sham_gain=st.fmean(sham),
        own_vs_sham=st.fmean(identity),
        improving=int(sum(x > 0 for x in gains)),
        directional_derivative=st.fmean(residual),
    )
    if reps:
        result.update(
            interval=ci(gains, reps),
            own_vs_sham_interval=clustered_ci(comparison_groups, reps),
            directional_derivative_interval=ci(residual, reps),
        )
    if hits:
        result["one_pick"] = dict(
            players=picked,
            changed=replaced,
            context_hits=picks_before,
            personal_hits=picks_after,
            gain=st.fmean(hits),
            interval=ci(hits, reps) if reps else None,
        )
    return result


def evaluate(blocks):
    tests = {t: explain(blocks, t) for t in TASKS}
    for scope in FILTERS[1:]:
        tests[scope] = {t: explain(blocks, t, scope, reps=0) for t in TASKS}
    tests["smaller_update"] = {t: explain(blocks, t, sd=0.15, reps=0) for t in TASKS}
    return tests


def normalize(x):
    if isinstance(x, list):
        return [normalize(y) for y in x]
    if isinstance(x, dict):
        return {k: normalize(v) for k, v in x.items()}
    if isinstance(x, float):
        return round(x, 8)
    return x


def count_outcomes(blocks, early, scope="all"):
    n = moved = lost = must_move = must_stay = goof_move = goof_stay = right_loss = (
        wrong_loss
    ) = players = both = 0
    for group in blocks:
        for member in group:
            rows = [
                r
                for r in member[int(not early)]
                if (scope != "clean" or r[3]) and (scope != "new_opening" or r[4])
            ]
            players += int(len(rows) > 0)
            both += int({-1, 1}.issubset({r[2] for r in rows}))
            for a, b, route, *_ in rows:
                n += 1
                moved += a
                lost += b
                must_move += route == 1
                must_stay += route == -1
                goof_move += route == -1 and a == 1
                goof_stay += route == 1 and a == 0
                if route:
                    wrong = a != int(route == 1)
                    right_loss += b and not wrong
                    wrong_loss += b and wrong
    return dict(
        players=players,
        n=n,
        moved=moved,
        severe=lost,
        required=must_move + must_stay,
        wrong=goof_move + goof_stay,
        must_move=must_move,
        must_stay=must_stay,
        mistakenly_moved=goof_move,
        mistakenly_stayed=goof_stay,
        severe_wrong=wrong_loss,
        loss_even_with_right_group=right_loss,
        profile_coverage_both=both,
    )


def count_deeper(rows):
    d, h, y, z, c, g, u, v, early, moved = zip(*rows)
    later = [(dr, m) for dr, sv, e, m in zip(h, z, early, moved) if dr and sv and not e]
    return dict(
        n=len(rows),
        later_gap_and_loss=len(later),
        later_loss_within_better=sum(m == int(dr > 0) for dr, m in later),
        direction_agreement=sum(x == a for x, a in zip(d, h)),
        severe_agreement=sum(x == a for x, a in zip(y, z)),
        severe=sum(y),
        severe_confirmed=sum(x * a for x, a in zip(y, z)),
        severe_deep=sum(z),
        required=sum(x != 0 for x in d),
        required_confirmed=sum(x != 0 and x == a for x, a in zip(d, h)),
        required_deep=sum(a != 0 for a in h),
        reversed=sum(x * a == -1 for x, a in zip(d, h)),
        clean=sum(c),
        clean_confirmed=sum(x * a for x, a in zip(c, g)),
        depths=[st.median(u), st.median(v)],
    )


def verify_tables(blocks, expected):
    for name, early, scope in [
        ("early", True, "all"),
        ("later", False, "all"),
        ("later_clean", False, "clean"),
        ("later_new_opening", False, "new_opening"),
    ]:
        counts = count_outcomes(blocks, early, scope)
        for k, n in counts.items():
            assert expected[name][k] == n, (name, k, n)
    with gzip.open(ROOT / "audit.json.gz", "rt") as f:
        data = json.load(f)
    assert count_deeper(data["deep"]) == expected["deep"]
    for stage, members in data["pairs"].items():
        assert len(members) == expected["early"]["players"]
        totals = dict(
            pairs=sum(n for n, m in members),
            players=sum(n > 0 for n, m in members),
            earlier_miss=sum(m > 0 for n, m in members),
        )
        assert expected["reversal"][stage] == totals


def main():
    with gzip.open(ROOT / "reduced.json.gz", "rt") as f:
        blocks = json.load(f)
    expected = json.loads((ROOT / "results.json").read_text())
    actual = normalize(evaluate(blocks))
    for task in TASKS:
        a = actual[task]
        print(
            f"{task:13} {a['positive']:5}/{a['n']:5} | gain {a['gain']:+.6f} | 95% {a['interval']}"
        )
    assert actual == expected["tests"], "Personal-history calculation mismatch"
    assert sum(len(a) for g in blocks for a, b in g) == expected["early"]["n"]
    assert sum(len(b) for g in blocks for a, b in g) == expected["later"]["n"]
    verify_tables(blocks, expected)
    print("Reduced checks passed")


if __name__ == "__main__":
    main()
