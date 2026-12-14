"""Measure standalone prompt sizes and local latency. No paid model calls."""

from __future__ import annotations

import argparse
import json
import statistics
import time
from collections import Counter, defaultdict
from pathlib import Path

import tiktoken

from coach import BASE, packet, proof, read_studies, route, verify
from extract import games
from history import load, replay
from ideas import OBJECTIVES, PLAN_FILE, PREDICATES, context, parse_plans, predicates

INPUT = 2.00
OUTPUT = 8.00


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def quantify(encoder, send, receive):
    inp = len(encoder.encode_ordinary(send))
    out = len(encoder.encode_ordinary(receive))
    return dict(
        input_tokens=inp,
        output_tokens=out,
        scenario_usd=(inp * INPUT + out * OUTPUT) / 1_000_000,
        scenario_seconds_at_40_tps=0.5 + out / 40,
    )


def distributions(values):
    return dict(
        p50=round(statistics.median(values), 4),
        p95=round(statistics.quantiles(values, n=20, method="inclusive")[18], 4),
    )


def bench(fn, n=100):
    fn()
    wall = []
    cpu = []
    for i in range(n):
        a = time.perf_counter_ns()
        c = time.process_time_ns()
        fn()
        cpu.append((time.process_time_ns() - c) / 1e6)
        wall.append((time.perf_counter_ns() - a) / 1e6)
    return dict(n=n, wall_ms=distributions(wall), cpu_ms=distributions(cpu))


def history_cost(archive, encoder):
    """Approximate concatenation by adding independently tokenized games."""
    caps = (1, 8, 32, 128)
    players = Counter()
    sums = Counter()
    values = defaultdict(list)
    for headers, actions in games(archive):
        keep = [
            headers[c]
            for c in ("White", "Black")
            if headers[c] != "?" and players[headers[c]] < max(caps)
        ]
        if not keep:
            continue
        # No metadata, move numbers, comments, dates or identifiers.
        cost = len(encoder.encode_ordinary(" ".join(actions) + "\n"))
        for name in keep:
            players[name] += 1
            sums[name] += cost
            if players[name] in caps:
                values[players[name]].append(sums[name])
    return {str(k): dict(**distributions(v), players=len(v)) for k, v in values.items()}


def discovery_packet(rows):
    """Reconstruction of a small public development example, not an API transcript."""
    cards = []
    for game in (137, 506, 601, 611, 819, 973):
        r = next(z for z in rows if z["g"] == game)
        b = replay(r)
        m = b.parse_uci(r["m"])
        c = context(b)
        f = predicates(c, m, b.gives_check(m))
        cards.append(
            dict(move=b.san(m), features=[k for k, v in f.items() if v], permits_mate=bool(r["y"]))
        )
    scope = {
        "task": (
            "Design falsifiable chess decision tests. A position offers a choice about mate in one. "
            "Forecast an action someone might take and choose a comparison search. "
            "The examples come from different players. Never infer a motive or create a personal label."
        ),
        "return": (
            "One JSON array of at most six objects. No other keys. "
            "Each object contains if (1–4 distinct predicates, all required), forecast (attract or avoid), "
            "compare (1–3 ranking criteria), ask (reply_first or both_moves). "
            "For reply_first prefer preserving the exact opponent checking move."
        ),
        "features": dict(
            zip(
                PREDICATES,
                (
                    "the player just moved this same piece",
                    "the same target was under attack before their reply",
                    "our prior move started this attack",
                    "target worth at least three",
                    "recaptures the last capturer",
                    "move a queen",
                    "piece is attacked",
                    "all mating pieces stayed put on the last move",
                    "take an enemy piece",
                    "not check",
                    "their last move opened our line to this target",
                ),
            )
        ),
        "comparison": list(OBJECTIVES),
        "examples": cards,
    }
    return scope


def main(args):
    encoder = tiktoken.get_encoding("o200k_base")
    rows = load(args.events)
    packet_data = discovery_packet(rows)
    Path(args.sample).write_text(json.dumps(packet_data, indent=2) + "\n")
    proposed = PLAN_FILE.read_text().strip()
    plans = parse_plans(proposed)
    assert plans
    samples = json.loads((BASE / "examples" / "questions.json").read_text())
    cases = read_studies()
    measures = []
    for item in samples:
        study = verify(cases[item["case"]])
        request = packet(study, item["quote"])
        response = compact(dict(study=study.fingerprint, task=item["chosen"]))
        assert route(study, response) == item["chosen"]
        measures.append(quantify(encoder, request, response))
    s = verify(cases["01"])
    plan = compact(dict(study=s.fingerprint, task="take"))
    costs = dict(
        tokenizer="o200k_base",
        simulated_usd_per_million=dict(input=INPUT, output=OUTPUT),
        real_external_model_calls=0,
        discovery=quantify(encoder, compact(packet_data), proposed),
        questions=measures,
        medians={k: statistics.median(v[k] for v in measures) for k in measures[0]},
        benchmark=dict(
            parse_ideas=bench(lambda: parse_plans(proposed), 1000),
            route=bench(lambda: route(s, plan), 1000),
            verify=bench(lambda: verify(cases["01"])),
            render=bench(lambda: proof(s), 200),
        ),
    )
    costs["san_tokens"] = history_cost(args.archive, encoder)
    Path(args.output).write_text(json.dumps(costs, indent=2) + "\n")
    print(json.dumps(costs["medians"]))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive")
    p.add_argument("events")
    p.add_argument("output")
    p.add_argument("sample")
    main(p.parse_args())
