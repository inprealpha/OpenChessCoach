"""Minimal local research policy. No network, storage, or chess-engine dependencies."""
from dataclasses import dataclass, field
from math import log, sqrt
from secrets import randbelow
from typing import Callable

FIND, SHOW = 0, 1
# Two directions, two prespecified looks. Total one-family error budget = .05.
LOOKS = {12: .005, 50: .020}
MARGIN = .05


def radius(n: int) -> float:
    """One-sided Hoeffding radius at a scheduled look, for scores in [-1, 1]."""
    return sqrt(2 * log(1 / LOOKS[n]) / n)


def threshold(n: int) -> int:
    """Smallest count of favorable signs that clears the practical margin."""
    return next((w for w in range(n + 1) if 2*w/n - 1 - radius(n) > MARGIN), n + 1)


def recommendation(n: int, show_wins: int, find_wins: int) -> int | None:
    if n not in LOOKS:
        return None
    need = threshold(n)
    if show_wins >= need:
        return SHOW
    if find_wins >= need:
        return FIND
    return None


@dataclass(frozen=True)
class Assignment:
    episode: str       # local opaque ID, idempotency key
    arm: int           # assigned order, even if the player later changes it
    p_show: float
    first_day: int     # whole local study days, set by trusted application code
    last_day: int


@dataclass
class Trial:
    """One person, one versioned contrast and one registered comparison.

    This is an in-memory state machine. A real caller must persist assignment
    atomically before rendering, enforce consent and game status, and supply
    trusted dates, idempotency keys, and validated first-attempt results.
    """
    version: str
    pending: Assignment | None = None
    closed: dict[str, tuple[Assignment, bool | None]] = field(default_factory=dict)
    winner: int | None = None
    withdrawn: bool = False
    earliest_offer: int = 0

    def offer(self, episode: str, day: int, *, opt_in: bool,
              both_fit: bool, safe_to_coach: bool, fresh_probe_reserved: bool,
              direct_request: bool = False, draw: Callable[[int], int] = randbelow,
              ) -> Assignment | None:
        if (self.withdrawn or not opt_in or not both_fit or not safe_to_coach
                or direct_request or not fresh_probe_reserved or not episode
                or day < self.earliest_offer):
            return None
        if self.pending is not None:
            return self.pending if self.pending.episode == episode else None
        if episode in self.closed or self.winner is not None or len(self.closed) >= max(LOOKS):
            return None
        arm = draw(2)
        if type(arm) is not int or arm not in (FIND, SHOW):
            raise ValueError("bad randomizer")
        self.pending = Assignment(episode, arm, .5, day + 2, day + 6)
        return self.pending

    def close(self, episode: str, day: int, first_unassisted: bool | None,
              *, valid: bool = True) -> bool:
        """True only on a new transition. Invalid or late probes count as unknown.

        An early attempt outside the window that exposes the item must be
        reported with valid=False. Timeout is recorded by passing None on or
        after expiry. The first accepted closure is final, including missing.
        """
        a = self.pending
        if a is None or a.episode != episode or self.withdrawn or day < a.first_day - 2:
            return False
        if first_unassisted is not None and type(first_unassisted) is not bool:
            raise ValueError("expected Boolean or missing")
        if valid and (day < a.first_day or (first_unassisted is None and day <= a.last_day)):
            return False
        y = first_unassisted if valid and a.first_day <= day <= a.last_day else None
        self.closed[episode] = (a, y)
        self.earliest_offer = max(a.last_day+1, day)
        self.pending = None
        n, sw, fw = self.signs()
        self.winner = recommendation(n, sw, fw)
        return True

    def signs(self) -> tuple[int, int, int]:
        pairs = [(a.arm, y) for a, y in self.closed.values() if y is not None]
        sw = sum((arm == SHOW) == y for arm, y in pairs)
        return len(self.closed), sw, len(pairs) - sw

    def erase(self) -> None:
        self.withdrawn = True
        self.pending = None
        self.closed.clear()
        self.earliest_offer = 0
        self.winner = None
