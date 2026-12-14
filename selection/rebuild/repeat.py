"""Aggregate player-paired rank tests and hypothetical follow-up availability."""

import json
from collections import Counter, defaultdict
from statistics import mean, median

import omissions
from selection import after_capture, evaluate, load_games, rows, shortlist, turns

SCORES = [
    "model",
    "flat",
    "expanded",
    "corrected",
    "listed",
    "blend",
    "personalBlend",
    "severe",
    "largest",
    "missing",
    "ratio",
    "width",
    "disagreement",
    "notBest",
    "gap",
    "legal",
    "uncertainty",
    "cue",
    "pooled",
    "personal",
]


def label_map(path):
    by_turn = {}
    for r in rows(path):
        k = (r["player"], r["game"], r["ply"])
        assert not r["skipped"] and k not in by_turn
        e, s, h = evaluate(r["prior"], r["played"], r["top"], r["played"] >= 1100)
        assert e == r["error"] and s == r["severe"] and abs(h - r["harm"]) < 1e-12
        by_turn[k] = (e, s, h, r["escape"])
    return by_turn


def rank_data(groups, label):
    """Doubled Mann–Whitney U statistics, with ties counted once."""
    result = []
    for seq in groups:
        pos = [x for x in seq if label(x)]
        neg = [x for x in seq if not label(x)]
        if not pos or not neg:
            continue
        r = [2 * len(pos) * len(neg)]
        for k in SCORES:
            p, n = [x.v[k] for x in pos], [x.v[k] for x in neg]
            r.append(sum((a > b) * 2 + (a == b) for a in p for b in n))
        result.append(r)
    return sorted(result)


def histories(blocks):
    train, personal = defaultdict(list), defaultdict(list)
    for block in blocks:
        for x in block:
            if x.game >= 8 or not x.own_new or not x.v:
                continue
            if x.player < 16:
                train[x.topic].append(x.label[0])
            personal[x.player, x.topic].append(x.label[0])
    for block in blocks:
        for x in block:
            if not x.test:
                continue
            pool = mean(train[x.topic])
            local = personal[x.player, x.topic]
            adjusted = (sum(local) + 12 * pool) / (len(local) + 12)
            x.v.update(pooled=pool, personal=adjusted, corrected=x.v["model"] + adjusted - pool)
    return {k: [len(vals), sum(vals)] for k, vals in sorted(train.items())}


def future(games, blocks):
    """One hypothetical completion after the first eight games. No response data."""
    day = 86_400_000
    times = []
    out = defaultdict(Counter)
    for p in range(16, 48):
        batch = games[p * 12 : p * 12 + 12]
        group = blocks[p * 12 : p * 12 + 12]
        cutoff = max(g["finish"] for g in batch[:8])
        delays = [(g["stamp"] - cutoff) / day for g in batch[8:]]
        times.append(delays)
        for policy in ("unreviewed", "cheap", "warm"):
            opts = [[x for x in b if (x.clean if policy == "unreviewed" else x.allowed)] for b in group]
            c = out[policy]
            index = next((j for j in range(7, -1, -1) if opts[j]), None)
            if index is None:
                continue
            c["anchor"] += 1
            a = (
                after_capture(opts[index])
                if policy == "unreviewed"
                else shortlist(opts[index], cap=1 if policy == "cheap" else 4)
            )
            c[a.cue] += 1

            def match(j, strict=False, a=a, opts=opts):
                return any(
                    x.key != a.key and x.cue == a.cue and (not strict or x.unseen) for x in opts[j]
                )

            c["backlog"] += any(j != index and match(j) for j in range(8))
            c["game9"] += match(8)
            c["anyLaterGame"] += any(match(j) for j in range(8, 12))
            for days in (0, 1, 7):
                valid = [j for j in range(8, 12) if delays[j - 8] >= days]
                c[f"atLeast{days}d"] += any(match(j) for j in valid)
                c[f"unseen{days}d"] += any(match(j, True) for j in valid)
    return dict(
        eligibility={k: dict(v) for k, v in out.items()},
        gapMinutes8to9=round(median(row[0] for row in times) * 1440, 2),
        daysTo12=round(median(row[-1] for row in times), 3),
        negativeGaps=sum(row[0] < 0 for row in times),
        earliestGame9GapHours=round(min(row[0] for row in times) * 24, 2),
        allShortHistory=sum(
            max(len(g["moves"]) for g in games[p * 12 : p * 12 + 8]) <= 3 for p in range(16, 48)
        ),
        possible={
            d: [
                sum(row[0] >= d for row in times),
                sum(row[-1] >= d for row in times),
                sum(t >= d for row in times for t in row),
            ]
            for d in (0, 1, 7)
        },
    )


def summarize(folder):
    games, p = load_games(folder, True)
    blocks = turns(games, p)
    train = histories(blocks)
    weights = omissions.fit(blocks)
    checks = label_map(folder / "independent-test.jsonl")
    extra = {(r["p"], r["g"], r["i"]): r for r in rows(folder / "expanded.jsonl")}
    held = [x for b in blocks for x in b if x.test]
    rolled, players = defaultdict(list), defaultdict(list)
    details = Counter()
    for x in held:
        k = (x.player, x.game, x.ply)
        x.ref = checks[k]
        e = extra[k]
        x.v["expanded"] = x.v["model"] - e["delta"]
        details["searched"] += "mass" in e
        details["rescued"] += e["delta"] > 0
        rolled[x.player, x.game].append(x)
        players[x.player].append(x)
    assert len(held) == len(checks)
    results = dict(
        held=len(held),
        games=len(rolled),
        zeroEligible=32 * 4 - len(rolled),
        players=len(players),
        history=train,
        mixed={**weights, **omissions.evaluate(players.values())},
        validHistory=sum(
            x.player >= 16 and x.game < 8 and x.own_new and bool(x.v) for b in blocks for x in b
        ),
        developmentLater=sum(
            x.player < 16 and x.game >= 8 and x.own_new and bool(x.v) for b in blocks for x in b
        ),
        removedRepeats=sum(
            x.player >= 16 and x.game >= 8 and not x.own_new and bool(x.v) for b in blocks for x in b
        ),
        extra=details,
        delay=future(games, blocks),
        fields=SCORES,
    )
    results["sumMass"] = {
        s: round(sum(x.v[s] for x in held), 8)
        for s in ("model", "flat", "listed", "missing", "expanded")
    }
    results["moves"] = {
        s: sum(x.extra[s] for x in held) for s in ("maiaTop", "stockfishTop", "covered")
    }
    results["moves"]["outsideButSound"] = sum(not x.extra["covered"] and not x.label[0] for x in held)
    results["moves"]["outsideAndError"] = sum(not x.extra["covered"] and x.label[0] for x in held)
    results["moves"]["outsideButSoundNative"] = sum(
        not x.extra["covered"] and not x.ref[0] for x in held
    )
    results["byScore"] = []
    for b in range(5):
        group = [x for x in held if min(4, int(x.v["model"] * 5)) == b]
        results["byScore"].append(
            [
                len(group),
                round(sum(x.v["model"] for x in group), 8),
                sum(x.label[0] for x in group),
                sum(x.ref[0] for x in group),
            ]
        )
    results["topMove"] = []
    for b in range(5):
        group = [x for x in held if min(4, int((1 - x.v["uncertainty"]) * 5)) == b]
        results["topMove"].append(
            [
                len(group),
                round(sum(1 - x.v["uncertainty"] for x in group), 8),
                sum(x.extra["maiaTop"] for x in group),
            ]
        )
    # What does the score mean among the boards we would actually prioritize?
    # Preserve a uniform draw among all ties at a cap and weight games equally.
    results["calibration"] = {}
    for cap in (1, 2, 4, 8):
        sums = [0.0, 0.0, 0.0]
        size = 0
        for seq in rolled.values():
            n = min(cap, len(seq))
            size += n
            threshold = sorted((x.v["model"] for x in seq), reverse=True)[n - 1]
            tie = sum(x.v["model"] == threshold for x in seq)
            allot = (n - sum(x.v["model"] > threshold for x in seq)) / tie
            for x in seq:
                score = x.v["model"]
                if score < threshold:
                    continue
                weight = (allot if score == threshold else 1) / n
                for j, value in enumerate((score, x.label[0], x.ref[0])):
                    sums[j] += value * weight
        results["calibration"][cap] = [size, *[round(a, 8) for a in sums]]
    results["cross"] = {}
    for m, name in enumerate(("error", "severe")):
        results["cross"][name] = [
            [sum(x.label[m] == a and x.ref[m] == b for x in held) for b in (False, True)]
            for a in (False, True)
        ]
    results["ranks"] = {}
    for depth, field in [("D10", "label"), ("SF17", "ref")]:
        for m, name in enumerate(("error", "severe")):
            results["ranks"][depth + " " + name] = rank_data(
                players.values(), lambda x, field=field, m=m: getattr(x, field)[m]
            )
    overlap = {
        p
        for p in players
        if games[p * 12 + 8]["stamp"] < max(g["finish"] for g in games[p * 12 : p * 12 + 8])
    }
    usable = {
        p: sum(any(x.allowed for x in seq) for seq in blocks[p * 12 : p * 12 + 8]) for p in players
    }
    results["reviewableHistory"] = Counter(usable.values())
    complete = [seq for p, seq in players.items() if p not in overlap and usable[p] == 8]
    results["ranks"]["SF17 full history"] = rank_data(complete, lambda x: x.ref[0])
    results["ranks"]["SF17 no overlap"] = rank_data(
        [v for p, v in players.items() if p not in overlap], lambda x: x.ref[0]
    )
    results["scheduler"] = json.loads((folder / "scheduler.json").read_text())
    strict = [[x for x in seq if x.unseen] for seq in players.values()]
    results["unseen"] = sum(map(len, strict))
    results["ranks"]["D10 strict"] = rank_data(strict, lambda x: x.label[0])
    results["ranks"]["SF17 strict"] = rank_data(strict, lambda x: x.ref[0])
    severe = [x for x in held if x.label[1] and x.extra["reply"]]
    native = [x for x in held if x.ref[1] and x.extra["reply"]]
    assert all(x.ref[3] is not None for x in native + severe)
    results["replies"] = dict(
        shallow=len(severe),
        native=len(native),
        nativeRecovered=sum(x.ref[3] for x in native),
        recovered=sum(x.extra["recovered"] for x in severe),
        allTheWay=sum(x.extra["full"] for x in severe),
        severeReply=sum(x.extra["reply_severe"] for x in severe),
        confirmed=sum(x.extra["recovered"] and x.ref[3] for x in severe),
        both=sum(x.extra["recovered"] and x.extra["reply_severe"] for x in severe),
    )
    results["mixed"]["maxScore"] = [
        round(mean(max(x.v[k] for x in seq) for seq in rolled.values()), 8) for k in omissions.NAMES
    ]
    results["onePerGame"] = {}
    for method in SCORE_SUBSET:
        columns = [[] for _ in range(4)]
        for seq in rolled.values():
            a = (
                seq
                if method == "uniform"
                else [x for x in seq if x.v[method] == max(y.v[method] for y in seq)]
            )
            for j, f in enumerate(("label", "ref")):
                for m in range(2):
                    columns[2 * j + m].append(mean(getattr(x, f)[m] for x in a))
        results["onePerGame"][method] = [round(sum(col), 8) for col in columns]
    filtered = [[x for x in seq if x.ply >= 9] for seq in rolled.values()]
    small = [seq for seq in filtered if seq]
    cap = dict(
        n=sum(map(len, small)),
        games=len(small),
        players=len({seq[0].player for seq in small}),
        entries={},
    )
    for mode, old in [("width", True), ("ratio", False)]:
        for count in (1, 2, 4, 8, 128):
            for measure in ("listed", "model", "severe", "largest", "cost", "blend", "personalBlend"):
                picks = [shortlist(seq, measure, count, old) for seq in small]
                cap["entries"][f"{mode}_{count}_{measure}"] = [
                    sum(min(count, len(seq)) for seq in small),
                    *[sum(getattr(x, f)[m] for x in picks) for f in ("label", "ref") for m in (0, 1)],
                ]
    results["budget"] = cap
    return results


SCORE_SUBSET = (
    "uniform",
    "model",
    "expanded",
    "flat",
    "listed",
    "blend",
    "personalBlend",
    "severe",
    "largest",
    "missing",
    "ratio",
    "width",
    "disagreement",
    "notBest",
    "personal",
    "corrected",
)
