"""Cold-search comparison on preselected timing cases. Resumes case by case."""
from __future__ import annotations

import argparse, gzip, json, time
from pathlib import Path

from plan import Engine, Goal, digest, replay, solve

SKIM, REF, AUDIT = 384, 8192, 65536


def record_path(path):
    """Prefer a local rerun. A release archive keeps saved data in records/."""
    p = Path(path)
    if p.exists() or p.is_absolute() or p.parent != Path("."):
        return p
    code = Path(__file__).resolve().parent
    if code.name == "src":
        stored = code.parent / "records" / p.name
        if stored.exists():
            return stored
    return p


def read(path):
    p = record_path(path)
    with (gzip.open(p, "rt") if p.suffix == ".gz" else p.open()) as f:
        return [json.loads(row) for row in f]


def audit_cases(cases):
    return sorted(cases, key=lambda c: digest("timing-audit-v1", c["key"]))[:40]


def bench(case, engine, stage):
    b = replay(case["history"])
    goal = Goal(**case["goal"])
    assert goal.holds(b, b.parse_uci(case["now"]))
    b.push_uci(case["played"])
    record = dict(key=case["key"], costs={})
    def run(name, fn):
        tm, n, c, bounds = time.perf_counter(), engine.nodes, engine.calls, engine.bounds
        data = fn()
        record["costs"][name] = [engine.nodes-n, engine.calls-c, engine.bounds-bounds,
                                 round(time.perf_counter()-tm, 4)]
        record[name] = data
        return data
    try:
        if stage == "reference":
            skim = run("skim", lambda: solve(b, goal, engine, SKIM))
            budget = SKIM * sum(int(bool(row)) for pair in skim.values() for row in pair)
            run("pv1", lambda: engine.search(b, budget))
            run("pv4", lambda: engine.search(b, budget, k=4))
            run("full", lambda: solve(b, goal, engine, REF))
        elif stage == "audit":
            run("full", lambda: solve(b, goal, engine, AUDIT))
        else:
            raise ValueError("Unknown stage")
    except ValueError as exc:
        record["unsupported"] = str(exc)
    return record


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("stage", choices=["reference","audit"])
    p.add_argument("--cases", default="cases.jsonl")
    p.add_argument("--out")
    p.add_argument("--limit", type=int, default=None)
    p.add_argument("--extend",action="store_true",help="Expand the original 40-case audit to all cases")
    a = p.parse_args()
    cases = read(a.cases)
    path = Path(a.out or a.stage + ".jsonl")
    if a.stage == "audit":
        original = audit_cases(cases)
        cases = original + [c for c in cases if c not in original] if a.extend else original
    cases = cases[:a.limit]
    done = {x["key"] for x in read(path)} if path.exists() else set()
    tm = time.perf_counter()
    engine = Engine()
    print(engine.engine.id, "to process",len(cases) - len(done), flush=True)
    try:
        with path.open("a") as f:
            for i,c in enumerate(cases, start=1):
                if c["key"] in done:
                    continue
                x = bench(c,engine,a.stage)
                print(json.dumps(x,separators=(",",":")), file=f, flush=True)
                if i%5==0 or i==1 or i==len(cases):
                    t = time.perf_counter()-tm
                    print(f"{i}/{len(cases)} after {t:.1f}s, {engine.nodes/1e6:.1f}M, {engine.nodes/t/1e3:.1f}kn/s, {engine.bounds} bounds",flush=True)
    finally:
        engine.close()


if __name__ == "__main__":
    main()
