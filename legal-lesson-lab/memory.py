"""Bounded, local observations for one concrete question. No prose memory."""

from __future__ import annotations

import secrets
from collections import Counter, deque
from dataclasses import dataclass
from hashlib import blake2b

from exact import material, mates
from ideas import Idea, context, predicates

WINDOW = 28
CAPACITY = 12
FAMILIES = ("game", "assisted", "replay", "sibling", "exercise")


def key(text, salt):
    return blake2b(text.encode(), key=salt, digest_size=16).digest()


def position_key(b, salt):
    variants = (" ".join(view.fen().split()[:4]) for view in (b, b.mirror()))
    return key(min(variants), salt)


@dataclass(frozen=True)
class Fact:
    day: int
    game: bytes
    board: bytes
    outcome: str


def observe(b, action, plan):
    """Do not trust an imported role, move grade or recalled explanation."""
    if action not in b.legal_moves:
        raise ValueError("Invalid historical choice")
    if (
        b.is_check()
        or not 6 <= b.ply() <= 100
        or b.occupied.bit_count() < 10
        or material(b, b.turn) < -3
        or b.legal_moves.count() < 4
    ):
        return None
    c = context(b)
    if not c.threats:
        return None
    risky = []
    total = 0
    failed = False
    for candidate in b.legal_moves:
        applies = plan.match(predicates(c, candidate, b.gives_check(candidate)))
        b.push(candidate)
        danger = bool(mates(b, first=True))
        b.pop()
        total += int(danger)
        if candidate == action:
            failed = danger
        if applies and danger:
            risky.append(candidate)
    if not risky or total >= b.legal_moves.count():
        return None
    return "matched" if action in risky else "other" if failed else "defended"


class Ledger:
    """A single local cue for one player. Use one independent instance per cue."""

    def __init__(self, plan: Idea):
        self._plan = plan
        self._salt = secrets.token_bytes(16)
        self._rows = deque(maxlen=CAPACITY)
        self._day = -1
        self._last_offer = None
        self.practice = Counter()

    def _advance(self, day):
        if type(day) is not int or day < self._day:
            raise ValueError("Replay finished games in date order")
        self._day = day
        while self._rows and day - self._rows[0].day >= WINDOW:
            self._rows.popleft()

    def ingest(self, day, game, board, action, kind="game"):
        if kind not in FAMILIES:
            raise ValueError("Unrecognized provenance")
        if kind != "game":
            self.practice[kind] += 1
            return "practice"
        self._advance(day)
        g = key(str(game), self._salt)
        p = position_key(board, self._salt)
        if any(g == x.game or p == x.board for x in self._rows):
            return "duplicate"
        result = observe(board, action, self._plan)
        if result is None:
            return "no opportunity"
        self._rows.append(Fact(day, g, p, result))
        return result

    def digest(self, day):
        self._advance(day)
        events = [v.outcome for v in self._rows]
        counts = Counter(events)
        recent = events[-3:]
        # A threshold invites a question. It never confirms a motive.
        if not events:
            status = "quiet"
        elif recent == ["defended"] * 3:
            status = "rest"
        elif (
            len(events) >= 4
            and counts["matched"] >= 2
            and counts["defended"] >= 1
            and len({v.day for v in self._rows}) >= 3
        ):
            status = "offer"
        else:
            status = "wait"
        return dict(
            opportunities=len(events),
            matching=counts["matched"],
            other_misses=counts["other"],
            defended=counts["defended"],
            status=status,
        )

    def issue(self, day):
        """Offer at most once per window. No second nudge after a decline."""
        state = self.digest(day)
        if state["status"] != "offer":
            return None
        if self._last_offer is not None and day - self._last_offer < WINDOW:
            return None
        self._last_offer = day
        return state

    def clear(self):
        self._rows.clear()
        self.practice.clear()
        self._day = -1
        self._last_offer = None
        self._salt = secrets.token_bytes(16)
