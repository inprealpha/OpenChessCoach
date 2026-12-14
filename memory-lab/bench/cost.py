"""Create deterministic legal but artificial positions to time the JS correction."""
from collections import Counter
from pathlib import Path
import argparse
import json
import math
import random
import subprocess
import chess


def random_position(rng):
    while True:
        board = chess.Board()
        for _ in range(14):
            choices = sorted(board.legal_moves, key=lambda m:m.uci())
            if not choices:
                break
            board.push(rng.choice(choices))
        if len(board.move_stack) != 14 or board.is_game_over():
            continue
        w = {m.uci(): 0.01+rng.random()**4 for m in sorted(board.legal_moves, key=lambda m:m.uci())}
        mass = math.fsum(w.values())
        return {k:v/mass for k,v in w.items()}


def expected(rows, queries):
    actual = Counter(r["played"] for r in rows)
    baseline = Counter()
    for r in rows:
        baseline.update(r["prior"])
    outputs = []
    for prior in queries:
        new = {m: value*(actual[m]+1)/(baseline[m]+1) for m,value in prior.items()}
        norm = math.fsum(new.values())
        outputs.append({m: v/norm for m,v in new.items()})
    return outputs


def run():
    rng = random.Random(428)
    rows = []
    for i in range(24):
        prior = random_position(rng)
        played = rng.choices(list(prior), weights=list(prior.values()))[0]
        rows.append({"ref": i, "prior": prior, "played": played, "stamp": "test"})
    queries = [random_position(rng) for _ in range(32)]
    payload = {"rows": rows, "queries":queries,
               "answers":[expected(rows,queries),expected(rows[1:],queries)]}
    raw = subprocess.check_output(["node",Path(__file__).with_name("cost.mjs")],
                                  input=json.dumps(payload).encode("ascii"))
    return json.loads(raw)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("cost-results.json"))
    args = parser.parse_args()
    text = json.dumps(run(), indent=2)+"\n"
    args.out.write_text(text)
    print(text)
