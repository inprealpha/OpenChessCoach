"""Timing only the local chess work. Requires a UCI engine for the optional search."""
from argparse import ArgumentParser
import json
import math
import platform
from statistics import median
import time
import chess
import chess.engine
from geometry import ROOT, after, board, examine, parse, rescue


def bench(fn, n):
    ms, unique = [], []
    for _ in range(n):
        start = time.perf_counter_ns()
        result = fn()
        ms.append((time.perf_counter_ns() - start) / 1e6)
        if result not in unique:
            unique.append(result)
    return dict(n=n, median_ms=round(median(ms), 3),
                p95_ms=round(sorted(ms)[math.ceil(n * .95) - 1], 3), results=unique)


def engine_result(engine, b, n):
    # Fresh UCI game clears search history and transposition state each time.
    info = engine.analyse(b, chess.engine.Limit(nodes=n), game=object())
    pv = info["pv"]
    return dict(move=b.san(pv[0]), pv=b.variation_san(pv[:5]), depth=info["depth"],
                white_score=str(info["score"].white()), actual_nodes=info["nodes"],
                bound="upper" if info.get("upperbound") else "lower" if info.get("lowerbound") else "none")


if __name__ == "__main__":
    cli = ArgumentParser(description=__doc__)
    cli.add_argument("--nodes", type=int, default=10000)
    cli.add_argument("--searches", type=int, default=12)
    cli.add_argument("--engine", nargs="+", help="Stockfish executable or node <stockfish.js>")
    args = cli.parse_args()
    b = board(ROOT)
    evidence = dict(chess_version=chess.__version__, python=platform.python_version(), fen=b.fen(),
                    proof=bench(lambda: (examine(b, "Rxa7 Re1 Kh2").text, rescue(b, "Rxa7").show()), 250))
    if args.engine:
        start = time.perf_counter()
        e = chess.engine.SimpleEngine.popen_uci(args.engine, timeout=10)
        try:
            e.configure({"Threads": 1, "Hash": 16})
            e.ping()
            evidence.update(engine=e.id["name"], boot_ms=round((time.perf_counter() - start) * 1000, 3),
                            threads=1, hash_mb=16, requested_nodes=args.nodes)
            for label, move in [("root", None), ("after_rook", "Rxa7"), ("after_queen", "Qxa7")]:
                root = after(b, parse(b, move)) if move else b
                evidence[label] = bench(lambda: engine_result(e, root, args.nodes), args.searches)
            # Separate untimed sensitivity check. Preserve legal move history.
            deeper = {}
            for line in ("", "Rxa7 Bxa7 Qxa7", "Qxa7 Bxa7 Rxa7", "Qxa7 Bxa7 Rxa7 Re1", "Qxa7 Re1 Rxe1"):
                position = b.copy()
                for token in line.split():
                    position.push_san(token)
                deeper[line or "root"] = engine_result(e, position, args.nodes * 10)
            evidence.update(deeper_node_target=args.nodes * 10, deeper=deeper)
        finally:
            e.quit()
    print(json.dumps(evidence, indent=2))
