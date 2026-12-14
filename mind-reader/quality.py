"""Check how often a repaired legal response also ranks well at a fixed search budget.
First exact variation in python-chess move order, before Stockfish scoring. No tuning.
Usage: python quality.py /path/to/stockfish Candidates2018.pgn Candidates2022.pgn Candidates2024.pgn
"""

import sys, json
from collections import Counter
from pathlib import Path
import chess.engine
from corpus import run


def allows_mate_in_one(b, m):
    after = b.copy(stack=False)
    after.push(m)
    for response in after.legal_moves:
        final = after.copy(stack=False)
        final.push(response)
        if final.is_checkmate():
            return True
    return False


def quality(paths, engine_path, nodes=100000):
    report = {}
    aggregate = Counter()
    with chess.engine.SimpleEngine.popen_uci(engine_path) as engine:
        engine.configure({"Threads": 1, "Hash": 16})
        report.update(
            {
                "stockfish": engine.id["name"],
                "threads": 1,
                "hash_mb": 16,
                "nodes": nodes,
                "python_chess": chess.__version__,
                "datasets": {},
            }
        )
        for path in paths:
            scores = Counter()
            items = []

            def assess(b, move, original, age):
                engine.configure({"Clear Hash": None})
                results = engine.analyse(
                    b,
                    chess.engine.Limit(nodes=nodes),
                    multipv=b.legal_moves.count(),
                    game=(path, len(items)),
                )
                best = results[0]
                chosen = next(x for x in results if x["pv"][0] == move)

                def record(p):
                    s = p["score"].pov(b.turn)
                    return {
                        "score": str(s),
                        "depth": p["depth"],
                        "sample": b.variation_san(p["pv"][:6]),
                    }

                top = best["score"].pov(b.turn)
                score = chosen["score"].pov(b.turn)
                scores["total"] += 1
                instant = allows_mate_in_one(b, move)
                avoidable = instant and any(not allows_mate_in_one(b, m) for m in b.legal_moves)
                scores["mate_in_one"] += int(instant)
                scores["avoidable_mate_in_one"] += int(avoidable)
                scores["engine_first"] += int(best["pv"][0] == move)
                if not top.is_mate() and not score.is_mate():
                    scores["finite_pair"] += 1
                    scores["within_50cp"] += int(top.score() - score.score() <= 50)
                    scores["over_200cp_worse"] += int(top.score() - score.score() > 200)
                if score.is_mate() and score.mate() < 0:
                    scores["still_mated"] += 1
                    scores["only_chosen_mated"] += int(not top.is_mate() or top.mate() > 0)
                items.append(
                    {
                        "original": original.fen(),
                        "study": b.fen(),
                        "age": age,
                        "avoidable_mate_in_one": avoidable,
                        "proposal": move.uci(),
                        "best": record(best),
                        "proposal_result": record(chosen),
                    }
                )

            summary = run(path, assess)
            assert scores["total"] == summary["king_moves"]["one_extra_reply"]
            aggregate.update(scores)
            report["datasets"][Path(path).name] = {
                "corpus": summary,
                "quality": scores,
                "inspected": items,
            }
    report["all"] = aggregate
    return report


if __name__ == "__main__":
    import argparse

    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("engine")
    cli.add_argument("files", nargs="+")
    cli.add_argument("--nodes", type=int, default=100000)
    args = cli.parse_args()
    print(json.dumps(quality(args.files, args.engine, args.nodes), indent=2))
