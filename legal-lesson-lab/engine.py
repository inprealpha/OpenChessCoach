"""Small, single-threaded UCI adapter with paired, cacheable node budgets."""

from __future__ import annotations

import os
import shutil
import time
from dataclasses import asdict, dataclass

import chess
import chess.engine


@dataclass(frozen=True)
class Reading:
    move: str
    cp: int | None
    mate: int | None
    line: tuple[str, ...]
    depth: int
    nodes: int
    bound: str

    @property
    def value(self):
        if self.cp is not None:
            return self.cp
        return 100000 if self.mate and self.mate > 0 else -100000

    def public(self):
        return asdict(self)


class Engine:
    def __init__(self, path=None):
        binary = path or os.getenv("SF") or shutil.which("stockfish")
        if not binary:
            raise RuntimeError("Supply a Stockfish executable with --engine or SF")
        self.session = chess.engine.SimpleEngine.popen_uci(binary, timeout=30)
        self.session.configure({"Threads": 1, "Hash": 16})
        self.name = self.session.id.get("name", "Stockfish")
        self.cache = {}
        self.engine_seconds = 0
        self.total_nodes = 0

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.session.quit()

    def read(self, b: chess.Board, nodes: int, move: chess.Move | None = None):
        if move is not None and move not in b.legal_moves:
            raise ValueError("Illegal root move")
        if not b.is_valid() or not any(b.legal_moves):
            raise ValueError("Engine expected a nonterminal standard board")
        key = (b.fen(), nodes, move.uci() if move else "")
        if key in self.cache:
            return self.cache[key]
        # Each fresh game resets hash and history. The short task is scoped
        # to this FEN, not to repetition claims or an earlier board history.
        start = time.perf_counter()
        info = self.session.analyse(
            b.copy(stack=False),
            chess.engine.Limit(nodes=nodes),
            game=object(),
            root_moves=[move] if move else None,
        )
        self.engine_seconds += time.perf_counter() - start
        score = info["score"].pov(b.turn)
        line = tuple(m.uci() for m in info["pv"][:5])
        out = Reading(
            line[0],
            score.score(),
            score.mate(),
            line,
            info["depth"],
            info["nodes"],
            "upper" if info.get("upperbound") else "lower" if info.get("lowerbound") else "",
        )
        self.cache[key] = out
        self.total_nodes += out.nodes
        return out
