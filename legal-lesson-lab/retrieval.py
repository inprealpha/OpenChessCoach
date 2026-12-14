"""Can a small vetted library answer the same concrete question in a new game?"""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from collections import Counter
from dataclasses import asdict, dataclass
from pathlib import Path

import chess

from coach import STUDIES, read_studies, verify
from engine import Engine
from exact import slow_mates
from history import load, replay
from siblings import original, sanitized, subjects


@dataclass(frozen=True)
class Witness:
    question: str
    checker: str
    guard: str
    start: str
    land: str
    exit: str

    def key(self, depth):
        return (self.question, self.checker, self.guard, self.start, self.land, self.exit)[:depth]


def normalized(board):
    b = board if board.turn else board.mirror()
    return " ".join(b.fen().split()[:4])


def proofs(b, attempt):
    """A coordinate-level witness that a king's apparent answer is covered."""
    situation = b.copy()
    situation.push(attempt)
    witnesses = []
    for check in slow_mates(situation):
        dead = situation.copy()
        dead.push(check)
        if list(dead.checkers()) != [check.to_square] or check.promotion:
            continue
        king = dead.king(dead.turn)

        def norm(j):
            return chess.square_name(j if dead.turn else chess.square_mirror(j))

        for apparent in dead.generate_pseudo_legal_moves(from_mask=1 << king):
            dst = apparent.to_square
            if apparent in dead.legal_moves or chess.square_distance(king, dst) != 1:
                continue
            if dead.is_capture(apparent) and dst != check.to_square:
                continue
            controls = dead.attackers(not dead.turn, dst, occupied=dead.occupied & ~(1 << king))
            if len(controls) != 1 or check.to_square in controls:
                continue
            guard = next(iter(controls))
            w = Witness(
                "take" if dst == check.to_square else "flight",
                chess.piece_name(dead.piece_type_at(check.to_square)),
                chess.piece_name(dead.piece_type_at(guard)),
                norm(check.from_square),
                norm(check.to_square),
                norm(dst),
            )
            witnesses.append((w, check, apparent, guard))
    return witnesses


def library():
    patterns = {}
    boards = set()
    for ident, record in read_studies().items():
        st = verify(record)
        boards.add(normalized(st.source))
        words = [
            w
            for w, c, step, g in proofs(st.source, st.attempt)
            if c == st.reply and step == st.exit and g == st.guard
        ]
        if len(words) != 1:
            raise ValueError("Released exercise is missing its exact role")
        patterns[ident] = words[0]
    return patterns, boards


def evaluate(rows, sf):
    measures = Counter()
    examples = {}
    bank, boards = library()
    t = time.perf_counter()
    questions = Counter()
    for row, k in subjects(rows, 120):
        measures["sources"] += 1
        b = replay(row)
        m = b.parse_uci(row["m"])
        reason, root = original(sf, b)
        if reason:
            measures[reason] += 1
            continue
        measures["playable"] += 1
        measures["same_board"] += int(normalized(b) in boards)
        options = proofs(b, m)
        measures["any_witness"] += int(bool(options))
        for key in sorted({w.question for w, c, step, g in options}):
            questions[key] += 1
        for name, depth in (
            ("same_geometry", 6),
            ("same_checker_and_guard", 3),
            ("same_checker", 2),
            ("same_question", 1),
        ):
            found = next(
                (
                    (k, w, c, step, guard)
                    for w, c, step, guard in options
                    for k, v in bank.items()
                    if v.key(depth) == w.key(depth)
                ),
                None,
            )
            if found is None:
                continue
            ident, w, c, step, guard = found
            measures[name] += 1
            if name == "same_checker_and_guard":
                if ident not in examples and not any(v.key(6) == w.key(6) for v in bank.values()):
                    examples[ident] = dict(
                        **sanitized(row),
                        mate=c.uci(),
                        apparent=step.uci(),
                        guard=chess.square_name(guard),
                        role=asdict(w),
                    )
    return dict(
        library_sha256=hashlib.sha256(STUDIES.read_bytes()).hexdigest(),
        patterns={k: asdict(v) for k, v in bank.items()},
        counts=measures,
        question_presence=questions,
        representatives=examples,
        seconds=round(time.perf_counter() - t, 3),
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("events")
    ap.add_argument("report")
    ap.add_argument("--engine")
    args = ap.parse_args()
    with Engine(args.engine) as e:
        result = evaluate(load(args.events), e)
    Path(args.report).write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result["counts"]))
