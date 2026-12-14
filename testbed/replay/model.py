# SPDX-License-Identifier: AGPL-3.0-or-later
"""Maia-3 5M (CSSLab) ONNX input/output adapter, batch of one, legal moves only.
The installed model/encoding are described by the upstream Maia-3 dataset and OpenChessCoach.
"""
import os
import numpy as np
from events import chess
import chess.engine
from contextlib import contextmanager


def board(moves):
    b = chess.Board()
    for san in moves:
        b.push_san(san)
    return b


def uci_index(move, turn):
    if move.promotion:
        return 4096 + (move.from_square % 8)*32 + (move.to_square % 8)*4 + 5-move.promotion
    mirror = 0 if turn else 56
    return (move.from_square ^ mirror)*64+(move.to_square ^ mirror)


def encode(b):
    out = np.zeros((1, 64, 97), dtype='float32')
    b = b.copy(stack=7)
    for h in range(7, -1, -1):
        use = (0 if b.turn else 56)
        for sq, p in b.piece_map().items():
            out[0, sq ^ use, h*12+p.piece_type-1+(p.color != b.turn)*6] = 1
        if b.move_stack:
            b.pop()
        else:
            for i in range(h):
                out[:, :, i*12:i*12+12] = out[:, :, h*12:h*12+12]
            break
    return out


class Model:
    def __init__(self):
        import onnxruntime as ort
        ort.disable_telemetry_events()
        opt = ort.SessionOptions()
        opt.inter_op_num_threads = opt.intra_op_num_threads = 1
        opt.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        self.model = ort.InferenceSession(os.environ['TESTBED_MAIA'],
                                          sess_options=opt, providers=['CPUExecutionProvider'])

    def __call__(self, b, s=1600, o=1600):
        out = self.model.run(None, dict(tokens=encode(b), self_elos=np.array(
            [s], dtype='int64'), oppo_elos=np.array([o], dtype='int64')))[0][0]
        moves = list(b.legal_moves)
        z = out[[uci_index(m, b.turn) for m in moves]].astype('float64')
        probs = np.exp(z-z.max())
        probs /= probs.sum()
        return {m.uci(): float(p) for p, m in sorted(zip(probs, moves), reverse=True, key=lambda it: it[0])}


@contextmanager
def engine():
    sf = chess.engine.SimpleEngine.popen_uci(os.environ['TESTBED_SF'], timeout=120)
    try:
        sf.configure({'Threads': 1, 'Hash': 16})
        yield sf
    finally:
        sf.quit()


def analyze(sf, b, nodes=10000, k=3, moves=None):
    result = sf.analyse(b, chess.engine.Limit(nodes=nodes), multipv=k, root_moves=[
                        b.parse_uci(m) for m in moves] if moves else None, game=object())
    return {entry['pv'][0].uci(): entry['score'].pov(b.turn).score(mate_score=10000) for entry in result}
