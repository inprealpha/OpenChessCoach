"""Constrained proposal language for a chess experiment.

A plan can ask for a conjunction of local predicates and rank legal siblings.
It cannot assert a conclusion, provide a move, or write to a learner record.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

import chess

from exact import VALUES, threat_if_idle

PREDICATES = (
    "same_piece",
    "standing_capture",
    "fresh",
    "valuable",
    "take_back",
    "queen",
    "in_danger",
    "stationary",
    "capture",
    "no_check",
    "exposed_capture",
)
OBJECTIVES = ("same_actor", "same_landing", "near_landing", "keep_trade", "keep_attack")
PLAN_FILE = Path(__file__).parent / "examples" / "proposals.json"


@dataclass(frozen=True)
class Idea:
    where: tuple[str, ...]
    forecast: str
    compare: tuple[str, ...]
    ask: str

    def match(self, facts: dict[str, bool]):
        return all(facts[k] for k in self.where)


def _flat(keys, choices, limit):
    if type(keys) is not list or not (1 <= len(keys) <= limit):
        raise ValueError("Expected a bounded list")
    if not all(type(k) is str and k in choices for k in keys):
        raise ValueError("Unknown operator")
    if len(set(keys)) != len(keys):
        raise ValueError("Duplicate operator")
    return tuple(keys)


def _unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Duplicate property")
    return obj


def parse_plans(raw: str):
    if type(raw) is not str or len(raw.encode()) > 4096:
        raise ValueError("Invalid proposal length")
    try:
        payload = json.loads(raw, object_pairs_hook=_unique)
    except (TypeError, RecursionError, json.JSONDecodeError) as ex:
        raise ValueError("Malformed proposal") from ex
    if type(payload) is not list or not (1 <= len(payload) <= 6):
        raise ValueError("Expected one to six proposals")
    ideas = []
    for p in payload:
        if type(p) is not dict or set(p) != {"if", "forecast", "compare", "ask"}:
            raise ValueError("Only tests, ordering and exercise choice are allowed")
        if p["ask"] not in ("reply_first", "both_moves") or p["forecast"] not in (
            "attract",
            "avoid",
        ):
            raise ValueError("Unknown forecast or exercise")
        pred = _flat(p["if"], PREDICATES, 4)
        goals = _flat(p["compare"], OBJECTIVES, 3)
        if any(set(q.where) == set(pred) for q in ideas):
            raise ValueError("Duplicate condition")
        ideas.append(Idea(pred, p["forecast"], goals, p["ask"]))
    return tuple(ideas)


class Context(NamedTuple):
    position: chess.Board
    before: chess.Board
    origin: chess.Board
    previous: chess.Move
    ours: chess.Move
    threats: tuple[chess.Move, ...]
    stationary: bool
    recapture_square: int | None


def context(b: chess.Board):
    if len(b.move_stack) < 2 or not b.is_valid() or b.is_check():
        raise ValueError("Expected two prior legal plies ending outside check")
    before = b.copy(stack=2)
    prev = before.pop()
    origin = before.copy(stack=1)
    ours = origin.pop()
    threats = tuple(threat_if_idle(b))
    stationary = bool(threats) and all(t.from_square != prev.to_square for t in threats)
    return Context(
        b,
        before,
        origin,
        prev,
        ours,
        threats,
        stationary,
        prev.to_square if before.is_capture(prev) else None,
    )


def predicates(c: Context, mv: chess.Move, check: bool):
    b = c.position
    src, dst = mv.from_square, mv.to_square
    # A standing target was on that square and attacked by this same man
    # immediately after the player's previous move. A newly arriving piece
    # of the same type on the same square would be a different target.
    capture = b.is_capture(mv)
    same = src == c.ours.to_square
    standing = (
        capture
        and dst != c.previous.to_square
        and b.piece_at(dst) is not None
        and b.piece_at(dst) == c.before.piece_at(dst)
        and c.before.piece_at(src) == b.piece_at(src)
        and bool(c.before.attacks_mask(src) & (1 << dst))
    )
    exposed = (
        capture
        and dst != c.previous.to_square
        and b.piece_at(dst) is not None
        and b.piece_at(dst) == c.before.piece_at(dst)
        and not (c.before.attacks_mask(src) & (1 << dst))
        and bool(chess.between(src, dst) & (1 << c.previous.from_square))
    )
    start = c.ours.from_square if same else src
    fresh = standing and not (c.origin.attacks_mask(start) & (1 << dst))
    return dict(
        same_piece=same,
        standing_capture=standing,
        fresh=bool(fresh),
        exposed_capture=exposed,
        valuable=VALUES[b.piece_type_at(dst) or 0] >= 3,
        take_back=capture and dst == c.recapture_square,
        queen=b.piece_type_at(src) == chess.QUEEN,
        in_danger=b.is_attacked_by(not b.turn, src),
        stationary=c.stationary,
        capture=capture,
        no_check=not check,
    )
