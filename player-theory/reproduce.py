"""Replay the public experiments. No network, accounts, model or personal answer file required."""

import argparse, json, random, time
from dataclasses import asdict
from statistics import median
import historical, scope, simulate
from coach import Event, Memory
from positions import ROOT


def all_results():
    return dict(
        historical=historical.evaluate(),
        simulation=dict(
            benchmark=simulate.benchmark(),
            crosscheck=simulate.crosscheck(),
            claim=simulate.misleading(),
            shift=simulate.shift(),
            display=simulate.displays(),
            delayed=simulate.delayed(),
            trace=simulate.trace(),
        ),
        scope=scope.evaluate(),
    )


def cost():
    timings = []
    for _ in range(100):
        m = Memory(simulate.ROWS)
        r = random.Random(25)
        for _ in range(12):
            start = time.process_time_ns()
            t = m.ask(0, r)
            timings.append((time.process_time_ns() - start) / 1_000_000)
            m.record(Event(0, "before", t.id, simulate.policy("old_flag", t)))
    raw = json.dumps([asdict(e) for e in m.events], separators=(",", ":"))
    return dict(
        asks=len(timings),
        median_cpu_ms=round(median(timings), 4),
        p95_cpu_ms=round(sorted(timings)[int(0.95 * len(timings))], 4),
        bytes_per_12=len(raw.encode()),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument(
        "--check", action="store_true", help="Recalculate and compare with results.json"
    )
    actions.add_argument("--trace", action="store_true", help="Show the clean scripted example")
    actions.add_argument(
        "--cost", action="store_true", help="Time the cached next-question selector"
    )
    a = parser.parse_args()
    if a.cost:
        print(json.dumps(cost(), indent=2))
    elif a.trace:
        print(json.dumps(simulate.trace(), indent=2))
    else:
        output = json.dumps(all_results(), indent=2)
        if a.check:
            expected = json.loads((ROOT / "results.json").read_text())
            if json.loads(output) != expected:
                raise SystemExit("Cached metrics and this run differ.")
            print("Reproduced the full cached metrics.")
        else:
            print(output)
