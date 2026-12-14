"""Verify the aggregate ledger and render TABLES.md. Python standard library only."""

import argparse
import json
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from random import Random
from statistics import mean

from figure import contrasts

ROOT = Path(__file__).resolve().parent
NAMES = {
    "unreviewed": "No review, capture first",
    "capture": "Reviewed, capture first",
    "first": "First eligible",
    "uniform": "Seeded uniform",
    "width": "Count then gap",
    "oldWarm": "Count then gap, four forecasts",
    "cheap": "Smallest sound share",
    "warm": "Listed errors, four forecasts",
    "two": "Listed errors, two forecasts",
    "loss": "Loss weighted, four forecasts",
    "neutral": "Listed errors, fixed 1500",
    "inclusive": "Include unlisted mass",
    "blend": "Pooled weight on unlisted mass",
    "once": "At most one extra probe",
    "probed": "Probe until the leader holds",
    "full": "Listed errors, every turn",
    "hindsight": "Largest known loss, answer visible",
}
PREDICTORS = {
    "model": "One minus listed sound mass",
    "flat": "Same at 1500 for both sides",
    "expanded": "Same after one more candidate check",
    "corrected": "Same base score plus personal correction",
    "listed": "Listed error mass only",
    "blend": "Pooled weight on unlisted mass",
    "personalBlend": "Personal weight on unlisted mass",
    "severe": "Mass on listed severe errors",
    "largest": "Largest individual probability of a listed severe error",
    "missing": "Unlisted mass only",
    "ratio": "One minus sound share",
    "width": "Fewest sound choices",
    "disagreement": "Top moves disagree",
    "notBest": "One minus probability of first engine move",
    "gap": "First to second score gap",
    "legal": "Legal move count",
    "uncertainty": "One minus top Maia probability",
    "cue": "Check or capture",
    "pooled": "Pooled topic history",
    "personal": "Personal topic history",
}


def quantile(xs, p):
    z = (len(xs) - 1) * p
    i = int(z)
    return xs[i] + (z - i) * (xs[min(i + 1, len(xs) - 1)] - xs[i])


def player_interval(values):
    """Pairs are differenced before resampling accounts."""
    n = len(values)
    rng = Random(217)
    boot = sorted(sum(rng.choices(values, k=n)) / n for _ in range(10000))
    return mean(values), quantile(boot, 0.025), quantile(boot, 0.975)


@lru_cache(None)
def empirical(plus, equal, minus):
    """Numerators for the exact empirical bootstrap distribution of a paired count.
    Element j represents (j - n) successes in excess of the comparator.
    """
    n = plus + equal + minus
    coeff = [1]
    for _ in range(n):
        nxt = [0] * (len(coeff) + 2)
        for j, v in enumerate(coeff):
            if v:
                nxt[j] += minus * v
                nxt[j + 1] += equal * v
                nxt[j + 2] += plus * v
        coeff = nxt
    assert sum(coeff) == n**n
    return tuple(coeff)


def paired_interval(strata, by_band=False):
    """Exact percentile interval, using the joint outcome in each sampled game."""
    counts = [sum(row[j] for row in strata) for j in range(3)]
    n = sum(counts)
    coeff = [1]
    for triplet in strata if by_band else [counts]:
        values = empirical(*triplet)
        new = [0] * (len(coeff) + len(values) - 1)
        for i, a in enumerate(coeff):
            if a:
                for j, b in enumerate(values):
                    if b:
                        new[i + j] += a * b
        coeff = new

    def q(k):
        threshold = k * sum(coeff)
        c = 0
        for j, v in enumerate(coeff):
            c += v
            if c * 40 >= threshold:
                return (j - n) * 100 / n

    return [(counts[0] - counts[2]) * 100 / n, q(1), q(39)]


def percentage(n, d):
    return f"{n / d:.1%}" if d else "—"


def fmt(values, digits=1):
    m, lo, h = values
    return f"{m:+.{digits}f} [{lo:+.{digits}f}, {h:+.{digits}f}]".replace("-0.0000", "0.0000")


def verify(data):
    c, r, s, h = [data[k] for k in ("cohort", "repeat", "single", "horizon")]
    assert c["sharedUsers"] == 0 and c["singleUsersBothSides"] == 512
    assert c["plies"] == [34522, 15545]
    assert r["games"] + r["zeroEligible"] == 128 and r["players"] == 32
    model = r["mixed"]
    assert s["omittedRate"] == model["errors"] / model["training"]
    assert all(0 <= x <= 1 for x in model["meanScore"] + model["maxScore"])
    for judge in ("D10", "SF17"):
        assert len(model[judge]["brier"]) == r["players"]
        assert all(
            len(row) == len(model["fields"]) and all(0 <= x <= 1 for x in row)
            for row in model[judge]["brier"]
        )
    assert sum(x[0] for x in r["byScore"]) == r["held"]
    assert sum(x[0] for x in r["topMove"]) == r["held"]
    assert sum(x[2] for x in r["topMove"]) == r["moves"]["maiaTop"]
    assert r["calibration"]["1"][0] == r["games"]
    assert r["calibration"]["1"][2:] == [r["onePerGame"]["model"][j] for j in (0, 2)]
    assert abs(sum(x[1] for x in r["byScore"]) - r["sumMass"]["model"]) < 1e-6
    for j in (2, 3):
        positive = [sum(r["cross"]["error"][1]), sum(row[1] for row in r["cross"]["error"])]
        assert sum(x[j] for x in r["byScore"]) == positive[j - 2]
    assert all(sum(map(sum, rows)) == r["held"] for rows in r["cross"].values())
    assert (
        r["moves"]["outsideButSound"] + r["moves"]["outsideAndError"] + r["moves"]["covered"]
        == r["held"]
    )
    assert abs(r["sumMass"]["model"] - r["sumMass"]["missing"] - r["sumMass"]["listed"]) < 1e-6
    for rows in r["ranks"].values():
        assert len(rows) <= r["players"]
        assert all(
            len(row) == len(r["fields"]) + 1 and all(0 <= v <= row[0] for v in row[1:]) for row in rows
        )
    for name in ("baseline", "reselected"):
        counters = s[name]
        assert sum(int(k) * v for k, v in counters["distribution"].items()) == counters["calls"]
        assert sum(counters["distribution"].values()) == counters["games"]
        assert 0 <= counters["calls"] <= counters["callsCap"] <= 4 * s["games"]
    pool, paths = s["change"]["pool"], s["change"]["paths"]
    assert pool["both"] + pool["shallowOnly"] == s["baseline"]["turns"]
    assert pool["both"] + pool["deepOnly"] == s["reselected"]["turns"]
    assert sum(p["n"] for p in paths.values()) == s["reselectPaired"]["warm"]["n"]
    assert paths["unchanged"]["n"] == s["reselectPaired"]["warm"]["same"]
    for k in ("shallow", "deep"):
        assert sum(p[k] for p in paths.values()) == s["reselectPaired"]["warm"][k][0]
    for k, coverage in s["change"]["coverage"].items():
        native = s["sources"]["SF17"][k]
        assert coverage["n"] == native["n"]
        assert coverage["missingError"] + coverage["listedError"] == native["errors"]
        assert 0 <= coverage["missingError"] <= coverage["missing"]
        assert 0 <= coverage["listedError"] <= coverage["n"] - coverage["missing"]
    for judge, methods in s["sources"].items():
        for d in methods.values():
            assert 0 <= d["severe"] <= d["errors"] <= d["n"] <= s["games"]
            assert [sum(row[i] for row in d["byBand"]) for i in range(3)] == [
                d["n"],
                d["errors"],
                d["severe"],
            ]
        for name, pair in s["comparisons"][judge].items():
            a, b = [methods[k] for k in name.split("-")]
            for metric, total in [("error", "errors"), ("severe", "severe")]:
                assert sum(map(sum, pair[metric])) == pair["n"]
                assert sum(row[1] for row in pair[metric]) >= pair["same"]
                if pair["n"] == a["n"] == b["n"]:
                    assert sum(row[0] - row[2] for row in pair[metric]) == a[total] - b[total]
    for judge, checks in [("D14", s["checks"]), ("Self14", s["checks14"])]:
        for k, record in s["sources"][judge].items():
            judge_only, native_only = s["disagreements"][k]["D14-SF17"]
            assert judge_only - native_only == record["errors"] - s["sources"]["SF17"][k]["errors"]
            assert (
                s["disagreements"][k]["flaggedWrong"] <= s["disagreements"][k]["flagged"] <= record["n"]
            )
        for field in ("n", "D14", "D14falseSound"):
            assert checks["retained"][field] + checks["flagged"][field] == checks["all"][field]
            assert checks["clash"][field] + checks["flipOnly"][field] == checks["flagged"][field]
        marked = checks["flagged"]
        assert marked["D14"] - marked["corrected"] + marked["new"] == marked["D18"]
    assert s["checks"]["all"]["n"] == s["union"]
    assert 0 <= s["selected14Overlap"] <= s["union"]
    assert s["checks14"]["all"]["n"] - s["selected14Overlap"] <= s["extraNative"]
    assert h["sampled"]["trigger"] <= h["listed"] <= h["candidates"]
    assert s["games"] == s["baseline"]["games"] == s["reselected"]["games"] == 256
    assert r["scheduler"]["offered"] == r["delay"]["eligibility"]["cheap"]["anchor"]
    assert r["scheduler"]["newGame24h"] == r["delay"]["eligibility"]["cheap"]["atLeast1d"]
    assert len(s["example"]) == 4 and s["example"][0]["grade"] == "Best"
    assert s["example"][1]["grade"] == "Mistake" and s["example"][1]["nativeError"]
    assert s["counterexample"][0]["scoreCp"] == 360
    for example in (s["example"], s["counterexample"]):
        best = max(example, key=lambda x: x["listed"])
        assert example[0]["nativeError"] is not best["nativeError"]
        assert all(
            x["nativeError"] == x["fixedError"] == (x["grade"] not in ("Best", "Good"))
            for x in (example[0], best)
        )


def report(data):
    out = []

    def say(text=""):
        out.extend([text, ""])

    def table(headers, body):
        def row(r):
            return "| " + " | ".join(map(str, r)) + " |"

        out.extend([row(headers), row(["---"] + ["---:"] * (len(headers) - 1))])
        out.extend(row(r) for r in body)
        out.append("")

    s = data["single"]
    r = data["repeat"]
    h = data["horizon"]
    say("# Choosing practice turns · numerical appendix")
    say(
        "Generated by [score.py](score.py) from [aggregate evidence](evidence.json). "
        "See [the chapter](README.md) for interpretation and [the methods](METHODS.md) for selection rules."
    )
    say("## One choice per game")
    say(
        "Each entry gives **errors / severe errors**. Errors include Inaccuracy, Mistake and Blunder. "
        "Severe errors include Mistake and Blunder. SF17 denotes native Stockfish 17.1. "
        "Loss is the average drop on the engine chance scale, in percentage points. "
        "The final column uses SF17. All three judges see the same D10-selected turns."
    )

    def record(judge, k):
        d = s["sources"][judge].get(k)
        return f"{d['errors']} / {d['severe']}" if d else "—"

    def loss(k):
        d = s["sources"]["SF17"][k]
        return f"{d['sumLoss'] * 100 / d['n']:.2f}"

    table(
        ["Frozen rule", "Games", "D10", "D14", "SF17", "Loss"],
        [
            [
                NAMES[k],
                s["sources"]["SF17"][k]["n"],
                record("D10", k),
                record("D14", k),
                record("SF17", k),
                loss(k),
            ]
            for k in s["fixed"]
        ],
    )
    u = s["uniformExpected"]
    say(
        f"Across eligible games, an exact uniform draw would average {u[0]:.2%} errors and {u[1]:.2%} severe at D10. "
        f"At least one D10 error occurred in {s['gamesWithError'][0]} games and a severe error in {s['gamesWithError'][1]}. "
        f"The ten rules selected {s['union']:,} distinct game-turns."
    )
    say("### Exploratory alternatives")
    say(
        "These alternatives use D10 inputs. "
        "The hindsight comparator reads the recorded grade to choose a turn. "
        "Its objective differs from every answer-hidden rule."
    )
    table(
        ["Rule", "Games", "D10", "SF17", "Loss"],
        [
            [NAMES[k], s["sources"]["SF17"][k]["n"], record("D10", k), record("SF17", k), loss(k)]
            for k in NAMES
            if k not in s["fixed"] and not k.endswith("14")
        ],
    )
    say("### Repeating selection at D14")
    say(
        f"Start with {s['unreviewedTurns']:,} turns passing the rules that require no engine. "
        "The forecast count is for the four-turn, rating-aware rule. The application skips forecasts for "
        "turns without listed errors and in games with a single eligible turn."
    )
    table(
        ["Selection inputs", "Available games", "Eligible turns", "Sum of caps", "Actual forecasts"],
        [
            [label, s[k]["available"], s[k]["turns"], s[k]["callsCap"], s[k]["calls"]]
            for label, k in [("D10", "baseline"), ("D14", "reselected")]
        ],
    )
    say(
        "The next rows use fresh D14 choices. Same counts identical turns at both input depths. "
        "The first pair of results uses native grades on both sets of choices, shown as errors / severe errors. "
        "The last column gives D14 grades on the D14 selections."
    )
    table(
        ["Selector", "Pairs", "Same", "D10 → SF17", "D14 → SF17", "D14 → D14"],
        [
            [
                NAMES[k],
                v["n"],
                v["same"],
                *[" / ".join(map(str, v[d])) for d in ("shallow", "deep")],
                record("Self14", k + "14"),
            ]
            for k in NAMES
            if k in s["reselectPaired"]
            for v in [s["reselectPaired"][k]]
        ],
    )
    pool = s["change"]["pool"]
    say(
        f"The two input depths retain {pool['both']:,} turns in common. Another {pool['shallowOnly']} qualify only at D10 "
        f"and {pool['deepOnly']} only at D14. In {pool['sameSet']} games the same turns make the four-choice shortlist, "
        f"including {pool['sameOrder']} in the same order. For each former forecast pick, locate the first stage at which it drops out. "
        "Error counts in both columns use native grades."
    )
    table(
        ["D10 forecast pick at D14", "Games", "D10 → SF17", "D14 → SF17"],
        [
            [label, row["n"], row["shallow"], row["deep"]]
            for k, label in (
                ("unchanged", "Still chosen"),
                ("ineligible", "Fails the evaluation filter"),
                ("offShortlist", "Eligible, outside the shortlist"),
                ("reranked", "On the shortlist, another turn wins"),
            )
            for row in [s["change"]["paths"][k]]
        ],
    )
    say("### Unlisted moves and repeated boards")
    say(
        "An unlisted move has no score in the saved candidate list. Count how often the recorded move at a selected turn "
        "was unlisted at the depth used for selection. Split native errors by whether that recorded move was in the list. "
        f"Forecasting every shortlisted turn except where there is only one choice of turn would require "
        f"{s['baseline']['callsAllFour']:,} calls at D10 and {s['reselected']['callsAllFour']:,} at D14."
    )
    table(
        ["Depth", "Rule", "Unlisted moves", "Errors on unlisted", "Errors on listed", "Total errors"],
        [
            [
                name,
                NAMES[k],
                r["missing"],
                r["missingError"],
                r["listedError"],
                r["missingError"] + r["listedError"],
            ]
            for name, suffix in (("D10", ""), ("D14", "14"))
            for k in ("cheap", "warm", "inclusive", "blend")
            for r in [s["change"]["coverage"][k + suffix]]
        ],
    )
    n = sum(int(k) * x for k, x in s["probes"].items())
    say(
        f"The extra-candidate experiment made {n} probes and found {s['probeSound']} sound moves. "
        "This adds engine work beyond the normal four-forecast selector."
    )
    exposure = s["exposure"]
    say(
        f"The {s['unreviewedTurns']:,} turns before the engine filter use {exposure['distinctBeforeEngine']:,} distinct board keys. "
        f"Username exclusion leaves {exposure['boards']} eligible D10 turns on boards found in the earlier sample. "
        "For each depth, count games where either the listed-error rule or the share rule selected a board from that sample. "
        "Also count any games sharing a selected board with a different game here. Remove both groups. "
        "The rightmost columns give native errors in the remaining games."
    )
    table(
        [
            "Selection depth",
            "Pairs",
            "Earlier board",
            "Shared board",
            "Remaining games",
            "Listed",
            "Share",
        ],
        [
            [d, x["paired"], x["seen"], x["repeated"], x["n"], *x["native"]]
            for d in ("D10", "D14")
            for x in [exposure[d]]
        ],
    )
    say("### Paired comparisons")
    say(
        "The first rule is the reference for each difference. **Wins** count games where only that rule finds an error. "
        "**Losses** count the reverse. **Same** counts identical turns. Intervals give the exact central 95% "
        "of a paired game bootstrap in percentage points. Each row is a separate comparison. "
        "Except where marked D14, choices use D10 inputs. At most four forecasts are used unless otherwise stated."
    )
    pairs = [
        ("warm-cheap", "Listed vs share"),
        ("cheap-uniform", "Share vs uniform"),
        ("warm-uniform", "Listed vs uniform"),
        ("warm-unreviewed", "Listed vs no review"),
        ("cheap-capture", "Share vs reviewed capture"),
        ("warm-two", "Four vs two forecasts"),
        ("warm-oldWarm", "Share vs count shortlist, four forecasts"),
        ("warm-loss", "Listed vs loss weighted"),
    ]
    extras = [
        ("warm-neutral", "Rated vs 1500"),
        ("inclusive-warm", "Inclusive vs listed"),
        ("blend-warm", "Pooled weight vs listed"),
        ("blend-inclusive", "Pooled weight vs inclusive"),
        ("probed-inclusive", "Probes vs inclusive"),
        ("probed-warm", "Probes vs listed"),
        ("full-warm", "Every turn vs four"),
        ("warm14-cheap14", "D14 listed vs share"),
        ("neutral14-cheap14", "D14 fixed 1500 vs share"),
        ("warm14-warm", "D14 vs D10 listed"),
        ("warm14-neutral14", "D14 rated vs 1500"),
        ("warm14-two14", "D14 four vs two forecasts"),
        ("warm14-loss14", "D14 listed vs loss weighted"),
        ("warm14-oldWarm14", "D14 share vs count shortlist"),
        ("warm14-uniform14", "D14 listed vs uniform"),
        ("cheap14-uniform14", "D14 share vs uniform"),
        ("inclusive14-warm14", "D14 inclusive vs listed"),
        ("blend14-warm14", "D14 pooled weight vs listed"),
        ("blend14-inclusive14", "D14 pooled weight vs inclusive"),
    ]
    for judge in ("D10", "D14", "Self14", "SF17"):
        say("#### " + ("D14 grades on new D14 choices" if judge == "Self14" else judge + " grades"))
        batch = []
        for pair, label in pairs + extras:
            if pair not in s["comparisons"][judge] or (
                judge in ("D10", "D14") and (pair, label) in extras
            ):
                continue
            row = s["comparisons"][judge][pair]
            wins, ties, losses = (sum(v[i] for v in row["error"]) for i in range(3))
            batch.append(
                [
                    label,
                    row["n"],
                    row["same"],
                    wins,
                    losses,
                    fmt(paired_interval(row["error"])),
                    fmt(paired_interval(row["severe"])),
                ]
            )
        table(["Comparison", "Pairs", "Same", "Wins", "Losses", "Error Δ", "Severe Δ"], batch)
    say("A sensitivity check resamples separately in each of the four rating bands.")
    table(
        ["Listed vs share", "Error Δ", "Severe Δ"],
        [
            [
                label,
                *[
                    fmt(paired_interval(s["comparisons"][judge][key][metric], True))
                    for metric in ("error", "severe")
                ],
            ]
            for judge, key, label in [
                ("D10", "warm-cheap", "D10 → D10"),
                ("D14", "warm-cheap", "D10 → D14"),
                ("SF17", "warm-cheap", "D10 → SF17"),
                ("Self14", "warm14-cheap14", "D14 → D14"),
                ("SF17", "warm14-cheap14", "D14 → SF17"),
            ]
        ],
    )
    say("### Native checks by rating")
    say(
        f"Each entry gives errors / severe errors. Each band has 64 games for D10 and {s['reselected']['games'] // 4} for D14 selection."
    )
    bands = ["Below 1200", "1200–1499", "1500–1799", "1800 and up"]

    def grouped(k, i):
        _, e, v = s["sources"]["SF17"][k]["byBand"][i]
        return f"{e} / {v}"

    table(
        ["Band", "Uniform", "D10 share", "D10 listed", "D14 share", "D14 listed"],
        [
            [b, *[grouped(k, i) for k in ("uniform", "cheap", "warm", "cheap14", "warm14")]]
            for i, b in enumerate(bands)
        ],
    )
    say("## Ranking later decisions within each player")
    say(
        "One half for ties and equal weight per eligible player. The first two columns use Inaccuracy or worse. "
        "The second pair uses Mistake or worse. Results are areas under the receiver operating characteristic curve."
    )

    def auc(group, k):
        i = r["fields"].index(k) + 1
        return [x[i] / x[0] for x in r["ranks"][group]]

    columns = ("D10 error", "SF17 error", "D10 severe", "SF17 severe")
    table(
        ["Score", *columns],
        [[PREDICTORS[k], *[f"{mean(auc(group, k)):.4f}" for group in columns]] for k in r["fields"]],
    )
    say(
        "The next intervals use 10,000 bootstrap samples of players. Changes are measured relative to one minus "
        "the listed sound mass. A positive change means higher ranking accuracy. All scores refer to entire eligible pools."
    )

    def diff(group, k):
        a, b = auc(group, k), auc(group, "model")
        return fmt(player_interval([u - v for u, v in zip(a, b, strict=True)]), 4)

    table(
        ["Change to the base score", "D10 error Δ", "SF17 error Δ"],
        [
            [PREDICTORS[k], diff("D10 error", k), diff("SF17 error", k)]
            for k in (
                "flat",
                "corrected",
                "personal",
                "expanded",
                "ratio",
                "disagreement",
                "notBest",
                "blend",
                "personalBlend",
            )
        ],
    )
    table(
        ["Base score", "Players", "AUC", "95% interval"],
        [
            [group, len(auc(group, "model")), f"{m:.4f}", f"[{lo:.4f}, {u:.4f}]"]
            for group in (*columns, "D10 strict", "SF17 strict", "SF17 no overlap", "SF17 full history")
            for m, lo, u in [player_interval(auc(group, "model"))]
        ],
    )
    say(
        f"Strict excludes positions seen from either side in earlier games and keeps {r['unseen']:,} of {r['held']:,} turns. No overlap excludes the account with a recorded finish crossing into game nine."
    )
    group = "SF17 full history"
    say(
        f"Full history further requires an eligible reviewed practice turn after move four in every history game. "
        f"This leaves {len(auc(group, 'model'))} accounts. In this sensitivity group, the AUC change with topic history "
        f"is {diff(group, 'corrected')}. The intervals use the same paired account bootstrap."
    )
    say("### Agreement and calibration")
    m = r["moves"]
    say(
        f"On {r['held']:,} decisions Maia's top move matched the recorded move {m['maiaTop']:,} times. "
        f"The top engine choice matched {m['stockfishTop']:,} times. "
        f"Of {r['held'] - m['covered']} unlisted moves, {m['outsideButSound']} were sound at D10 and "
        f"{m['outsideButSoundNative']} were sound under native grading."
    )
    table(
        ["Boundary", "Below both", "Only D10", "Only SF17", "Both"],
        [[k.title(), x[0][0], x[1][0], x[0][1], x[1][1]] for k, x in sorted(r["cross"].items())],
    )
    p = r["replies"]
    say(
        f"After a D10 severe error, {p['severeReply']} of {p['shallow']} replies were themselves severe errors. "
        f"The original side recovered to within 2.5 points or better in {p['recovered']} cases, including "
        f"{p['both']} that met both criteria. It recovered fully in {p['allTheWay']}. "
        f"Using native grades throughout, {p['nativeRecovered']} of {p['native']} met the 2.5-point criterion."
    )
    say("Scores are grouped into five bands of equal width. The first four exclude their upper end.")
    table(
        ["Base score band", "Turns", "Mean score", "D10 errors", "SF17 errors"],
        [
            [f"{i * 20}–{i * 20 + 20}%", n, percentage(score, n), percentage(e, n), percentage(v, n)]
            for i, (n, score, e, v) in enumerate(r["byScore"])
        ],
    )
    say("Maia's probability for its first move can be tested directly against the recorded choice.")
    table(
        ["First move forecast", "Turns", "Mean probability", "Actual match"],
        [
            [f"{i * 20}–{i * 20 + 20}%", n, percentage(pred, n), percentage(hit, n)]
            for i, (n, pred, hit) in enumerate(r["topMove"])
        ],
    )
    say(
        "For the base score, average the highest-scoring decisions within each game, then give games equal weight. A shorter game contributes all eligible turns if fewer than the stated cap."
    )
    table(
        ["Highest scores per game", "Turns", "Mean score", "D10 errors", "SF17 errors"],
        [
            [
                cap,
                n,
                percentage(score, r["games"]),
                percentage(e, r["games"]),
                percentage(v, r["games"]),
            ]
            for cap, (n, score, e, v) in r["calibration"].items()
        ],
    )
    mix = r["mixed"]
    say("### A middle weight for unlisted moves")
    say(
        f"In the first eight development games per account, {mix['errors']} of {mix['training']} unlisted moves were D10 errors. "
        f"The pooled variant adds {mix['errors'] / mix['training']:.1%} of unlisted mass to listed error mass. "
        f"The personal version uses each account's earlier unlisted moves ({mix['personalHistory']:,} total) and gives the pooled rate a prior weight of 12. "
        "Both were explored after seeing the initial results."
    )
    say(
        f"Weighting each test account equally gives observed rates of {mix['D10']['rate']:.1%} at D10 and "
        f"{mix['SF17']['rate']:.1%} under native grading. Brier loss is the mean squared difference between the score and the binary error label. Lower is better. "
        "The final two columns instead average the top-scoring decision in each game."
    )
    table(
        ["Score", "Mean", "Brier D10", "Brier SF17", "Mean at top", "SF17 error at top"],
        [
            [
                PREDICTORS[k],
                f"{mix['meanScore'][i]:.1%}",
                *[f"{mean(v[i] for v in mix[j]['brier']):.4f}" for j in ("D10", "SF17")],
                f"{mix['maxScore'][i]:.1%}",
                percentage(r["onePerGame"][k][2], r["games"]),
            ]
            for i, k in enumerate(mix["fields"])
        ],
    )

    def brier_comparison(a, b, judge):
        i, j = map(mix["fields"].index, (a, b))
        return fmt(player_interval([row[i] - row[j] for row in mix[judge]["brier"]]), 4)

    table(
        ["Brier change", "D10", "SF17"],
        [
            [title, *[brier_comparison(a, b, j) for j in ("D10", "SF17")]]
            for a, b, title in [
                ("blend", "listed", "Pooled vs listed"),
                ("blend", "model", "Pooled vs inclusive"),
                ("personalBlend", "blend", "Personal vs pooled"),
            ]
        ],
    )
    say("### One place to pause")
    say(
        f"One maximum score per game across {r['games']} games, including the opening. "
        f"{r['zeroEligible']} of 128 games have no qualifying turn. Ties split equally. "
        "Cells show expected percentages of games with a recorded error at the chosen turn."
    )
    table(
        ["Selection score", *columns],
        [
            [PREDICTORS.get(k, "Uniform"), *[percentage(v[i], r["games"]) for i in (0, 2, 1, 3)]]
            for k in ["uniform", *r["fields"]]
            if k in r["onePerGame"]
            for v in [r["onePerGame"][k]]
        ],
    )
    b = r["budget"]
    say(
        f"Restricting to move five onward leaves {b['n']:,} decisions in {b['games']} games by {b['players']} accounts. "
        "The original count-and-gap order was fixed before the test. The share order was examined later. "
        "Shortlists of length one need no forecast. Larger rows show maximum work before skipping turns "
        "with no listed errors. Counts use listed error mass."
    )
    batch = []
    for mode, name in [("width", "Count then gap"), ("ratio", "Share")]:
        for cap in (1, 2, 4, 8, 128):
            calls, e, severe_count, v, w = b["entries"][f"{mode}_{cap}_listed"]
            batch.append(
                [name, "All" if cap == 128 else cap, 0 if cap == 1 else calls, e, v, severe_count, w]
            )
    table(["Order", "Cap", "Forecasts up to", *columns], batch)
    say(
        "Compare four-forecast objectives on the same shortlists. The largest-probability rule uses one listed severe error. The severe-mass rule sums over all listed severe errors."
    )
    batch = []
    for mode, name in [("width", "Count then gap"), ("ratio", "Share")]:
        for metric, desc in [
            ("listed", "Listed errors"),
            ("model", "Include unlisted"),
            ("blend", "Pooled weight"),
            ("personalBlend", "Personal weight"),
            ("severe", "Severe mass"),
            ("largest", "Largest probability"),
            ("cost", "Loss weighted"),
        ]:
            _, e, sev, v, w = b["entries"][f"{mode}_4_{metric}"]
            batch.append([name, desc, e, v, sev, w])
    table(["Order", "Objective", *columns], batch)
    say("## Delayed availability")
    delay = r["delay"]
    say(
        "Assume a prompted turn was completed at the latest finish time of games one through eight. "
        "No learner was observed doing this. Every availability count uses the same broad situation."
    )
    table(
        [
            "Prompt rule",
            "Initial turn possible",
            "Another archived game",
            "Any of games 9–12",
            "At least 24 h",
            "At least 7 days",
        ],
        [
            [NAMES[k], v["anchor"], v["backlog"], v["anyLaterGame"], v["unseen1d"], v["unseen7d"]]
            for k, v in sorted(delay["eligibility"].items())
        ],
    )
    say(
        "The final two columns also exclude boards seen from either side in previous games. "
        "The game must start after the indicated delay. A later practice date could use a much older game."
    )
    a = delay["eligibility"]["cheap"]
    say(
        f"For the share rule, the first offer was in check {a.get('check', 0)} times, after a capture {a.get('capture', 0)} times "
        f"and classified as other {a.get('other', 0)} times. Across all 32 histories, the median gap from the last finish "
        f"to game nine was {delay['gapMinutes8to9']} minutes. The median to game twelve was {delay['daysTo12']} days."
    )
    table(
        ["Start after cutoff", "Game 9", "Any of games 9–12", "Games out of 128"],
        [
            [label, *delay["possible"][str(d)]]
            for d, label in [(0, "Any nonnegative gap"), (1, "At least 24 h"), (7, "At least 7 days")]
        ],
    )
    say(
        f"Histories with eight games of three plies or fewer numbered {delay['allShortHistory']}. "
        f"The earliest next start relative to the last recorded finish was {delay['earliestGame9GapHours']} hours."
    )
    sch = r["scheduler"]
    say(
        f"The direct scheduler replay opened {sch['offered']} turns for {sch['accounts']} histories. "
        f"At 24 hours {sch['due']} were due, {sch['backlog']} had older matches and {sch['newGame24h']} had later matches. "
        f"It rejected {sch['duplicateBlocked']} duplicate imports and {sch['openBlocked']} already opened ordinary offers "
        f"as follow-ups. All {sch['reload']} reserved offers survived a reload."
    )
    say("## When searches disagree")
    say("### Repeated players, all twelve games")
    counts = h["checks"]["trigger"]
    say(
        f"Among {h['listed']:,} eligible listed moves, {h['sampled']['trigger']} showed a strong conflict. "
        "That requires a difference of at least ten points on the chance scale or a newly visible forced mate against. "
        "The rows below give error-boundary disagreements with higher-budget references in those cases. "
        "The last three columns use native Stockfish at 300,000 nodes. False sound counts errors called sound. "
        "Severe counts disagreements at the Mistake threshold. Loss gives mean absolute discrepancy in points."
    )
    table(
        ["Response to a D10 conflict", "D16", "D18", "SF17", "False sound", "Severe", "Loss"],
        [
            [
                desc,
                *[counts[k + " vs " + d] for d in ("D16", "D18", "SF17")],
                counts[k + " false sound vs SF17"],
                counts[k + " severe vs SF17"],
                f"{100 * counts[k + ' loss vs SF17'] / h['sampled']['trigger']:.2f}",
            ]
            for k, desc in [
                ("root", "Keep D10"),
                ("reply", "Trust D10 reply"),
                ("deeper", "Search at D14"),
                ("adaptive", "D14 and trust reply if still in conflict"),
            ]
        ],
    )
    say(
        f"There were {counts['missedMate10']} newly visible mates at D10. The conflict persisted "
        f"at D14 in {counts['persist14']} cases and at D18 in {counts['persist18']}. "
        f"D18 and the native reference disagreed on {counts['D18vsSF17']} of the flagged grades. "
        f"The ledger also covers two enriched comparison sets of {h['sampled']['flip']} and {h['sampled']['rest']} turns. Neither estimates population prevalence."
    )
    say("### Additional games, one selected decision at a time")
    say(
        "The reference is SF17 at 180,000 nodes. In each grade column, the first count is an error only under that depth. "
        "The second is an error only under SF17. D14 flags include a strong conflict or a flip across Best or Good after checking the reply. "
        "The final column counts D14 versus SF17 disagreements inside those flags."
    )
    rows = []
    for name in ("uniform", "cheap", "warm", "uniform14", "cheap14", "warm14", "neutral14"):
        d = s["disagreements"][name]
        rows.append(
            [
                "D14" if name.endswith("14") else "D10",
                NAMES[name.removesuffix("14")],
                *[
                    " / ".join(map(str, d[t + "-SF17"])) if t + "-SF17" in d else "—"
                    for t in ("D10", "D14")
                ],
                d["flagged"],
                d["flaggedWrong"],
            ]
        )
    table(
        [
            "Choices",
            "Rule",
            "D10 only / SF17 only",
            "D14 only / SF17 only",
            "Flags",
            "Disagreements in flags",
        ],
        rows,
    )
    say(
        f"The fixed and reselected unions overlap at {s['selected14Overlap']:,} game-turns. "
        "Within a union each selected turn counts once. The fixed union uses the ten original rules. "
        "The D14 union uses nine reviewed rules, fixed 1500, the inclusive score and the pooled weight. The sets should not be added."
    )
    for title, name in [("D10 choices held fixed", "checks"), ("D14 choices rebuilt", "checks14")]:
        checks = s[name]
        say("#### " + title)
        table(
            ["Subset", "Turns", "D14 vs SF17", "Reply vs SF17", "D18 vs SF17"],
            [
                [
                    label,
                    checks[k]["n"],
                    checks[k]["D14"],
                    checks[k]["trustReply"] if k != "retained" else "—",
                    checks[k]["D18"] if k != "retained" else "—",
                ]
                for k, label in [
                    ("clash", "Strong conflict"),
                    ("flipOnly", "Boundary only"),
                    ("flagged", "Either trigger"),
                    ("retained", "No trigger"),
                ]
            ],
        )
        a = checks["flagged"]
        say(
            f"Of {a['n']} flagged cases, D18 resolved {a['corrected']} disagreements and introduced {a['new']}. "
            f"D18 and the D14 reply check gave different grades across the boundary in {a['reply14VsD18']} cases. "
            f"At D18, {a['D18persist']} conflicts or boundary changes remained. "
            f"Trusting the D18 reply whenever either trigger remained gave {a['trustReply18']} disagreements. "
            f"At the severe threshold D14 and D18 disagreed with SF17 in {a['D14severe']} and {a['D18severe']} cases respectively."
        )
    say(
        "Only flagged cases received a D18 check. Unflagged disagreements show why the trigger cannot certify an individual grade."
    )
    return "\n".join(out).rstrip() + "\n"


def hashes():
    for row in (ROOT / "SHA256SUMS").read_text().splitlines():
        digest, relative = row.split("  ", 1)
        if sha256((ROOT / relative).read_bytes()).hexdigest() != digest:
            raise SystemExit(f"Checksum mismatch for {relative}")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run with assertions enabled")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check", action="store_true", help="Verify checksums, cross-totals and the generated appendix"
    )
    parser.add_argument("--evidence", type=Path, default=ROOT / "evidence.json")
    parser.add_argument(
        "--figure", action="store_true", help="Write the paired-interval SVG to standard output"
    )
    args = parser.parse_args()
    if args.check:
        hashes()
    ledger = json.loads(args.evidence.read_text())
    verify(ledger)
    if args.figure and not args.check:
        print(contrasts(ledger, paired_interval), end="")
        raise SystemExit(0)
    output = report(ledger)
    if args.check:
        if (ROOT / "comparison.svg").read_text() != contrasts(ledger, paired_interval):
            raise SystemExit("Figure differs from the supplied chart")
        if (ROOT / "TABLES.md").read_text() != output:
            raise SystemExit("Tables differ from the supplied appendix")
        print("Verified checksums, paired totals, the figure and all appendix tables.")
    else:
        print(output, end="")
