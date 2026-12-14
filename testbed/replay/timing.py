# SPDX-License-Identifier: AGPL-3.0-or-later
"""Warm wall-clock and CPU costs of a local two-model policy. No UI or network in the timed path."""
from bank import Model, engine, analyze, pull, board
from policy import normalize
import numpy as np
import json
import time


def stats(vals):
    return {'n': len(vals), 'median_ms': float(np.percentile(vals, 50)*1000), 'p95_ms': float(np.percentile(vals, 95)*1000)}


def run():
    db = pull('priors.jsonl')
    roots = list(db)[:139]
    # Simulate a known answer on the highest-prior branch. No human labels enter timing.
    fixtures = []
    for r in roots:
        b = board(r)
        opt = next(iter(db[r]))
        entry = r+(b.san(b.parse_uci(opt)),)
        played = next(iter(db[entry]))
        fixtures.append((r, opt, played))
    t = time.perf_counter()
    model = Model()
    start_ms = (time.perf_counter()-t)*1000
    _ = model(board(roots[0]))
    query = []
    cpu = []
    algebra = []
    positions = []
    for r, obs, played in fixtures:
        t = time.perf_counter()
        tc = time.process_time()
        b = board(r)
        parent = model(b)
        opts = [m for m, p in list(parent.items())[:5] if m !=
                obs and p >= .05 and not b.gives_check(b.parse_uci(m))]
        if not opts:
            continue
        b.push_uci(opts[0])
        q = model(b)
        posterior = normalize(np.array([p**(5/6)*(3 if m == played else 1) for m, p in q.items()]))
        _ = posterior.max() <= .5
        cpu.append(time.process_time()-tc)
        query.append(time.perf_counter()-t)
        positions.append(b)
        t = time.perf_counter()
        for _ in range(100):
            _ = normalize(np.array([p**(5/6)*(3 if m == played else 1) for m, p in q.items()])).max() <= .5
        algebra.append((time.perf_counter()-t)/100)
    result = dict(model_load_ms=start_ms, warm_query_wall=stats(query),
                  warm_query_cpu=stats(cpu), update_wall=stats(algebra))
    print(result, flush=True)
    brief = []
    wide = []
    overall = []
    with engine() as sf:
        _ = analyze(sf, positions[0], nodes=5000, k=2)
        for b in positions[:48]:
            start = time.perf_counter()
            _ = analyze(sf, b, nodes=24000, k=6)
            t = time.perf_counter()
            brief.append(t-start)
            _ = analyze(sf, b, nodes=90000, k=b.legal_moves.count())
            end = time.perf_counter()
            wide.append(end-t)
            overall.append(end-start)
    result.update(engine_24k=stats(brief), engine_90k=stats(wide), engine_combined=stats(overall))
    return result


if __name__ == '__main__':
    result = run()
    print(result)
    with open('timing.json', 'w') as f:
        json.dump(result, f, indent=2)
