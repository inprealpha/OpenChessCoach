"""Aggregate the player-disjoint cohort, preserving paired discordances."""

import json
from collections import Counter, defaultdict
from hashlib import sha256
from statistics import mean

from repeat import label_map
from selection import additional, cp, evaluate, fixed, key, load_games, rows, turns, wc
from stability import fresh_checks


def reranking(folder, games, priors, blocks, combined, deeper, native):
    """Locate the first step where a former winner falls out at D14."""
    counts = Counter()
    coverage = defaultdict(lambda: Counter(n=0, missing=0, missingError=0, listedError=0))
    groups = {
        name: Counter(n=0, shallow=0, deep=0)
        for name in ("unchanged", "ineligible", "offShortlist", "reranked")
    }
    for r in rows(folder / "reselected.jsonl"):
        i = r["i"]
        seq = blocks[i]
        assert {x.ply for x in seq if x.clean} == set(map(int, r["roots"]))
        before = {x.ply: x.v["ratio"] for x in seq if x.allowed}
        after = {}
        for raw, pool in r["roots"].items():
            if len(pool) < 2 or abs(wc(cp(pool[0]["score"]))) >= 0.9:
                continue
            top = cp(pool[0]["score"])
            legal = priors[i]["features"][raw]["n"]
            sound = sum(
                not evaluate(
                    top, cp(c["score"]), j == 0 or c["san"].endswith("#"), c["score"].get("mate", 0) > 0
                )[0]
                for j, c in enumerate(pool)
            )
            after[int(raw)] = sound / legal
        assert len(after) == deeper[i]["n"]
        counts["both"] += len(before.keys() & after.keys())
        counts["shallowOnly"] += len(before.keys() - after.keys())
        counts["deepOnly"] += len(after.keys() - before.keys())
        old = sorted(before, key=lambda p: (-before[p], p))[:4]
        new = sorted(after, key=lambda p: (after[p], p))[:4]
        counts["sameSet"] += set(old) == set(new)
        counts["sameOrder"] += old == new
        picked = combined[i]
        for suffix in ("", "14"):
            for k in ("warm", "cheap", "blend", "inclusive"):
                method = k + suffix
                ply = picked[method]
                if not ply:
                    continue
                move = games[i]["moves"][ply - 1]
                candidates = r["roots"][str(ply)] if suffix else move["candidates"]
                listed = any(c["uci"] == move["uci"] for c in candidates)
                c = coverage[method]
                c["n"] += 1
                c["missing"] += not listed
                c["listedError" if listed else "missingError"] += native[i, ply][0]
        first, second = picked["warm"], picked["warm14"]
        if not first or not second:
            continue
        assert old[0] == picked["cheap"] and new[0] == picked["cheap14"]
        assert first in old and second in new
        group = (
            "unchanged"
            if first == second
            else "ineligible"
            if first not in after
            else "offShortlist"
            if first not in new
            else "reranked"
        )
        g = groups[group]
        g["n"] += 1
        for label, ply in (("shallow", first), ("deep", second)):
            g[label] += native[i, ply][0]
    return dict(pool=counts, paths=groups, coverage=coverage)


def aggregate(folder):
    games, priors = load_games(folder, False)
    blocks = turns(games, priors)
    saved = [fixed(i, seq) for i, seq in enumerate(blocks)]
    fields = list(saved[0])
    shallow = {(i, x.ply): x.label for i, seq in enumerate(blocks) for x in seq if x.clean}
    rated = {r["i"]: r for r in rows(folder / "picks10.jsonl")}
    deeper = {r["i"]: r for r in rows(folder / "picks14.jsonl")}
    controls = {r["i"]: r["selected"] for r in rows(folder / "controls14.jsonl")}
    assert set(controls) == set(deeper)
    d14_keys = [k for k in fields if k != "unreviewed"] + ["neutral", "inclusive", "blend"]
    rate = json.loads((folder / "requests.json").read_text())["omittedRate"]
    probes = {r["i"]: r for r in rows(folder / "probe.jsonl")}
    n = len(blocks)
    assert n == len(probes) == len(rated) == 256
    assert len(deeper) in (64, 256)
    for band in range(4):
        members = [i for i, g in enumerate(games) if g["band"] == band]
        order = sorted(
            members, key=lambda i: sha256(f"OpenChessCoach-reselect-v1|{i}".encode()).digest()
        )
        assert set(order[: len(deeper) // 4]) == set(deeper).intersection(members)
    labels = label_map(folder / "fresh-native.jsonl")
    union = {(i, x) for i, row in enumerate(saved) for x in row.values() if x is not None}
    assert {(i, p) for i, _, p in labels} == union
    native = {(i, p): v[:3] for (i, _, p), v in labels.items()}
    extra = {(i, p): v[:3] for (i, _, p), v in label_map(folder / "supplement.jsonl").items()}
    assert not set(extra) & set(native)
    native.update(extra)
    d14, checks, flags = fresh_checks(folder, native, "relabeled.json")
    self14, checks14, flags14 = fresh_checks(folder, native, "rerated.json")
    assert set(d14) == union
    for turn in union.intersection(self14):
        assert d14[turn] == self14[turn] and flags[turn] == flags14[turn]
    combined = []
    for i, seq in enumerate(blocks):
        a = rated[i]
        b = deeper.get(i, {})
        assert all(a[k] == saved[i][k] for k in ("unreviewed", "cheap", "warm"))
        if b:
            assert a["unreviewed"] == b["unreviewed"]
        assert sum(x.allowed for x in seq) == a["n"] and sum(x.clean for x in seq) == a["nUnreviewed"]
        add = additional(seq, rate)
        assert probes[i]["inclusive"] == add["inclusive"]
        item = dict(
            **saved[i], **add, neutral=a["neutral"], once=probes[i]["once"], probed=probes[i]["probed"]
        )
        for k in d14_keys:
            if k in ("warm", "cheap"):
                assert controls.get(i, {}).get(k) == b.get(k)
            item[k + "14"] = b.get("neutral") if k == "neutral" else controls.get(i, {}).get(k)
        combined.append(item)
    assert set(native) == {(i, p) for i, group in enumerate(combined) for p in group.values() if p}
    assert set(self14) == {
        (i, row[k + "14"]) for i, row in enumerate(combined) for k in d14_keys if row[k + "14"]
    }
    bands = [g["band"] for g in games]

    def counters(picks):
        return dict(
            games=len(picks),
            available=sum(bool(x["n"]) for x in picks.values()),
            turns=sum(x["n"] for x in picks.values()),
            callsCap=sum(min(x["n"], 4) for x in picks.values()),
            callsAllFour=sum(min(x["n"], 4) for x in picks.values() if x["n"] > 1),
            calls=sum(x["warmCalls"] for x in picks.values()),
            distribution=Counter(x["warmCalls"] for x in picks.values()),
        )

    valid = [[x for x in seq if x.allowed] for seq in blocks]
    out = dict(
        games=n,
        omittedRate=rate,
        baseline=counters(rated),
        reselected=counters(deeper),
        change=reranking(folder, games, priors, blocks, combined, deeper, native),
        unreviewedTurns=sum(x["nUnreviewed"] for x in rated.values()),
        union=len(union),
        extraNative=len(extra),
        fixed=fields,
        checks=checks,
        checks14=checks14,
        selected14Overlap=len(union.intersection(self14)),
        probes=Counter(r["probes"] for r in probes.values()),
        probeSound=sum(r["sound"] for r in probes.values()),
        uniformExpected=[
            round(mean(mean(x.label[j] for x in seq) for seq in valid if seq), 8) for j in range(3)
        ],
        gamesWithError=[sum(any(x.label[j] for x in seq) for seq in valid) for j in range(2)],
        disagreements={},
        sources={},
        comparisons={},
    )
    for name, table, keys in [
        ("D10", shallow, [k for k in combined[0] if not k.endswith("14")]),
        ("D14", d14, fields),
        ("Self14", self14, [k + "14" for k in d14_keys]),
        ("SF17", native, combined[0]),
    ]:
        for k in keys:
            chosen = [(i, table[i, row[k]]) for i, row in enumerate(combined) if row[k] is not None]
            entry = out["sources"].setdefault(name, {})
            entry[k] = dict(
                n=len(chosen),
                errors=sum(u[0] for _, u in chosen),
                severe=sum(u[1] for _, u in chosen),
                sumLoss=round(sum(u[2] for _, u in chosen), 8),
                byBand=[
                    [
                        len([i for i, _ in chosen if bands[i] == b]),
                        *[sum(u[j] for i, u in chosen if bands[i] == b) for j in (0, 1)],
                    ]
                    for b in range(4)
                ],
            )
        for a, b in [
            ("cheap", "width"),
            ("cheap", "uniform"),
            ("cheap", "capture"),
            ("cheap", "first"),
            ("warm", "cheap"),
            ("warm", "oldWarm"),
            ("warm", "two"),
            ("warm", "loss"),
            ("warm", "unreviewed"),
            ("loss", "cheap"),
            ("two", "cheap"),
            ("warm", "uniform"),
            ("warm", "neutral"),
            ("inclusive", "warm"),
            ("blend", "warm"),
            ("blend", "inclusive"),
            ("once", "inclusive"),
            ("probed", "inclusive"),
            ("probed", "warm"),
            ("full", "warm"),
            ("hindsight", "warm"),
            ("warm14", "cheap14"),
            ("warm14", "warm"),
            ("cheap14", "cheap"),
            ("warm14", "neutral14"),
            ("neutral14", "cheap14"),
            ("neutral", "cheap"),
            ("warm14", "two14"),
            ("warm14", "loss14"),
            ("warm14", "oldWarm14"),
            ("warm14", "uniform14"),
            ("cheap14", "uniform14"),
            ("inclusive14", "warm14"),
            ("blend14", "warm14"),
            ("blend14", "inclusive14"),
        ]:
            if a not in entry or b not in entry:
                continue
            paired = [(i, row[a], row[b]) for i, row in enumerate(combined) if row[a] and row[b]]
            pair = dict(n=len(paired), same=sum(p == q for _, p, q in paired))
            for m, metric in enumerate(("error", "severe")):
                deltas = [(bands[i], int(table[i, p][m]) - int(table[i, q][m])) for i, p, q in paired]
                pair[metric] = [
                    [sum(k == band and d == v for k, d in deltas) for v in (1, 0, -1)]
                    for band in range(4)
                ]
            out["comparisons"].setdefault(name, {})[a + "-" + b] = pair
    for k in fields:
        out["disagreements"][k] = dict(
            flagged=sum(flags[i, row[k]] for i, row in enumerate(saved) if row[k]),
            flaggedWrong=sum(
                flags[i, row[k]] and d14[i, row[k]][0] != native[i, row[k]][0]
                for i, row in enumerate(saved)
                if row[k]
            ),
        )
        for a, b, ta, tb in [
            ("D10", "SF17", shallow, native),
            ("D14", "SF17", d14, native),
            ("D10", "D14", shallow, d14),
        ]:
            vals = [(ta[i, row[k]][0], tb[i, row[k]][0]) for i, row in enumerate(saved) if row[k]]
            out["disagreements"][k][a + "-" + b] = [
                sum(x and not y for x, y in vals),
                sum(y and not x for x, y in vals),
            ]
    for k in d14_keys:
        picks = [(i, r[k + "14"]) for i, r in enumerate(combined) if r[k + "14"]]
        pairs = [(self14[x][0], native[x][0]) for x in picks]
        out["disagreements"][k + "14"] = dict(
            flagged=sum(flags14[x] for x in picks),
            flaggedWrong=sum(flags14[x] and self14[x][0] != native[x][0] for x in picks),
        )
        out["disagreements"][k + "14"]["D14-SF17"] = [
            sum(a and not b for a, b in pairs),
            sum(b and not a for a, b in pairs),
        ]
    # Preserve the same-game baseline for comparing new and old selection depth.
    out["reselectPaired"] = {}
    for k in d14_keys:
        pairs = [
            (native[i, combined[i][k]], native[i, combined[i][k + "14"]])
            for i in deeper
            if combined[i][k] and combined[i][k + "14"]
        ]
        out["reselectPaired"][k] = dict(
            n=len(pairs),
            same=sum(combined[i][k] == combined[i][k + "14"] and bool(combined[i][k]) for i in deeper),
            shallow=[sum(a[j] for a, b in pairs) for j in (0, 1)],
            deep=[sum(b[j] for a, b in pairs) for j in (0, 1)],
        )
    # A disjoint username need not imply a disjoint board.
    old = set()
    for g in rows(folder / "grades.jsonl"):
        old.update(key(m["fenBefore"]) for m in g["moves"])
        if g["moves"]:
            old.add(key(g["moves"][-1]["fenAfter"]))
    all_keys = {(i, x.ply): x.key for i, seq in enumerate(blocks) for x in seq}
    known = [all_keys[i, x.ply] in old for i, seq in enumerate(valid) for x in seq]
    out["exposure"] = dict(
        boards=sum(known),
        sameAsEarlierCorpus={
            k: sum(all_keys[i, r[k]] in old for i, r in enumerate(saved) if r[k])
            for k in ("warm", "cheap", "uniform")
        },
    )
    checked = Counter(x.key for seq in blocks for x in seq if x.clean)
    out["exposure"]["distinctBeforeEngine"] = len(checked)
    for d, suffix in (("D10", ""), ("D14", "14")):
        methods = ("warm" + suffix, "cheap" + suffix)
        chosen = defaultdict(set)
        seen = set()
        paired = set()
        for i, row in enumerate(combined):
            if not all(row[k] for k in methods):
                continue
            paired.add(i)
            for k in methods:
                board = all_keys[i, row[k]]
                chosen[board].add(i)
                if board in old:
                    seen.add(i)
        repeated = {i for ids in chosen.values() if len(ids) > 1 for i in ids}
        clean = paired - seen - repeated
        out["exposure"][d] = dict(
            paired=len(paired),
            boards=len(chosen),
            seen=len(seen),
            repeated=len(repeated),
            n=len(clean),
            native=[sum(native[i, combined[i][k]][0] for i in clean) for k in methods],
        )

    # Locate the worked example by its public movetext. Do not publish source IDs.
    def worked_example(prefix):
        ids = [
            i
            for i, g in enumerate(games)
            if " ".join(m["san"] for m in g["moves"][: len(prefix.split())]) == prefix
        ]
        assert len(ids) == 1
        i = ids[0]
        result = []
        for x in sorted(valid[i], key=lambda x: (-x.v["ratio"], x.ply))[:4]:
            q = priors[i]["features"][str(x.ply)]
            m = games[i]["moves"][x.ply - 1]
            assigned = next(
                (p for c, p in zip(m["candidates"], q["cover"], strict=True) if c["uci"] == m["uci"]),
                None,
            )
            result.append(
                dict(
                    ply=x.ply,
                    sound=q["sound"],
                    legal=q["n"],
                    listed=round(x.v["listed"], 6),
                    playedProbability=round(assigned, 6) if assigned is not None else None,
                    grade=m["grade"],
                    scoreCp=m["playedScore"].get("cp"),
                    fixedError=d14[i, x.ply][0] if (i, x.ply) in d14 else None,
                    nativeError=native[i, x.ply][0] if (i, x.ply) in native else None,
                )
            )
        return result

    out["example"] = worked_example(
        "e4 e5 Qf3 Nc6 Bc4 Nf6 g4 h6 h4 Bc5 g5 hxg5 hxg5 Rxh1 Kf1 Rxg1+ Kxg1 Nd4 Qe3 Nxc2 gxf6 Bxe3"
    )
    out["counterexample"] = worked_example("e4 e5 d4 Qe7 dxe5 Qxe5 Nc3 Bc5 Nf3 b5 Be3 b4 Nd5 Qxb2 Bxc5")
    return out
