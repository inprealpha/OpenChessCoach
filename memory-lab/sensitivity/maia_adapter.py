"""Native CPU acceleration checked against the deployed TS module."""
import hashlib
import json
import math
import os
from pathlib import Path
import random
import subprocess
import time
import chess
import numpy as np
import onnxruntime as ort

COMMIT = "992c0481cd344c590e56a1692b4985f7225dc946"
LOCK = "738c220e208f12d3ec1b65b85ed6f03235d317d508b34cbd58603a6f9591d2f8"
MODEL = "10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9"
ENGINE = "38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6"


def sha(file):
    with open(file, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify():
    repo = Path(os.environ["OCC_REPO"])
    commit = subprocess.check_output(["git", "-C", repo, "rev-parse", "HEAD"], text=True).strip()
    assert commit == COMMIT and sha(repo / "package-lock.json") == LOCK
    subprocess.run(["git", "-C", repo, "diff", "--quiet", "HEAD", "--", "packages"], check=True)
    assert sha(os.environ["OCC_MAIA"]) == MODEL
    assert sha(os.environ["OCC_ENGINE"]) == ENGINE


def encode(b):
    x = np.zeros((64, 97), dtype="float32")
    h = b.copy(stack=7)
    for j in range(7, -1, -1):
        flip = 0 if h.turn else 56
        for square, p in h.piece_map().items():
            channel = p.piece_type - 1 + int(p.color != h.turn) * 6
            x[square ^ flip, 12*j+channel] = 1
        if h.move_stack:
            h.pop()
    return x


def index(m, side):
    flip = 0 if side else 56
    if m.promotion:
        return 4096 + 32 * (m.from_square % 8) + 4 * (m.to_square % 8) + (5-m.promotion)
    return (m.from_square ^ flip) * 64 + (m.to_square ^ flip)


class Maia:
    def __init__(self):
        opt = ort.SessionOptions()
        opt.inter_op_num_threads = opt.intra_op_num_threads = 1
        self.session = ort.InferenceSession(os.environ["OCC_MAIA"], opt, providers=["CPUExecutionProvider"])

    def distribution(self, rows):
        tokens = np.stack([encode(b) for b, r, other in rows])
        feed = {"tokens": tokens,
                "self_elos": np.array([r for b, r, other in rows], dtype="int64"),
                "oppo_elos": np.array([other for b, r, other in rows], dtype="int64")}
        logits, = self.session.run(["logits_move"], feed)
        out = []
        for (board, *_), row in zip(rows, logits):
            moves = sorted(board.legal_moves, key=lambda m: m.uci())
            scores = np.array([row[index(m, board.turn)] for m in moves], dtype="float64")
            weight = np.exp(scores - np.max(scores))
            probs = weight / weight.sum()
            assert np.isfinite(probs).all()
            out.append({m.uci(): float(v) for m, v in zip(moves, probs)})
        return out


def examples():
    out = []
    fixed = [
        "", "e4", "e4 e5 Nf3", "e4 e5 Nf3 Nc6 Bc4 Bc5",
        "e4 e5 Nf3 Nc6 Bc4 Bc5 O-O", "e4 h5 e5 d5", "Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8",
        "a4 h5 a5 h4 a6 h3 axb7 hxg2", "a4 h5 a5 h4 a6 h3 axb7 hxg2 bxa8=Q"
    ]
    for i, line in enumerate(fixed):
        b = chess.Board()
        for san in line.split():
            b.push_san(san)
        out.append((b, 1100+i*100, 1890-i*81))
    gen = random.Random(409)
    while len(out) < 48:
        b = chess.Board()
        n = gen.choice([6, 7, 14, 15, 26, 27, 44, 45])
        for j in range(n):
            options = list(b.legal_moves)
            if not options:
                break
            b.push(gen.choice(options))
        if b.is_game_over():
            continue
        out.append((b, gen.randint(1100, 1999), gen.randint(995, 2100)))
    return out


def parity():
    verify()
    examples_ = examples()
    inputs = [([m.uci() for m in b.move_stack], r, other) for b, r, other in examples_]
    start = time.perf_counter()
    raw = subprocess.check_output(["node", Path(__file__).with_name("deployed.mjs")],
                                  input=json.dumps(inputs).encode(), timeout=240)
    ts_seconds = time.perf_counter() - start
    reference = json.loads(raw)
    runtime = Maia()
    start = time.perf_counter()
    native = runtime.distribution(examples_)
    seconds = time.perf_counter() - start
    err, hits = [], 0
    assert len(reference) == len(native) == len(examples_)
    for ref, p in zip(reference, native):
        assert ref.keys() == p.keys()
        err.extend(abs(ref[k] - p[k]) for k in p)
        hits += max(p, key=p.get) == max(ref, key=ref.get)
    assert max(err) < 1e-4, "Native forecast outside the frozen tolerance"
    return {"n": len(reference), "legal_options": len(err), "top_equal": hits,
            "largest_abs_difference": max(err), "mean_abs_difference": float(np.mean(err)),
            "native_seconds": round(seconds, 5), "ts_seconds_with_load": round(ts_seconds, 5),
            "model_sha256": MODEL, "engine_sha256": ENGINE, "commit": COMMIT,
            "onnxruntime": ort.__version__, "numpy": np.__version__, "chess": chess.__version__,
            "node": subprocess.check_output(["node", "--version"], text=True).strip()}


if __name__ == "__main__":
    print(json.dumps(parity(), indent=2))
