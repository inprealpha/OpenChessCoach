"""One volunteer, one preselected contrast, one pending follow-up. No dependencies."""
from dataclasses import dataclass, field
from math import log1p, log

RHO, GATE, MIN_OFFERS = .94, 3., 8
BET, BOUNDARY = .20, log(40.)  # two 2.5% one-sided anytime tests


@dataclass
class Tutor:
    n: int = 0
    recent: float = 0.
    log_for: float = 0.
    log_against: float = 0.
    crossed_for: bool = False
    crossed_against: bool = False
    paused: bool = False
    pending: tuple | None = None
    offered: list = field(default_factory=lambda: [0, 0])
    timely: list = field(default_factory=lambda: [0, 0])
    correct: list = field(default_factory=lambda: [0, 0])

    def probability(self):
        if self.paused:
            return 0.
        if self.n < MIN_OFFERS or abs(self.recent) < GATE:
            return .5
        return .75 if self.recent > 0 else .25

    def offer(self, uniform, deadline):
        """Call ONLY after willing, eligible, sealed choice. Persist before display."""
        if self.paused or self.pending is not None or not 0 <= uniform < 1:
            raise ValueError("No new randomization")
        p = self.probability()
        a = int(uniform < p)  # 1 = offer cue, 0 = neutral retry. Both end in line.
        self.pending = (a, p, deadline)
        return a

    def resolve(self, now, first_try=None, *, skipped=False):
        """True/False on first valid unaided probe. None for timeout or explicit skip."""
        if self.pending is None:
            raise ValueError("No pending offer")
        a, p, deadline = self.pending
        if skipped and first_try is not None:
            raise ValueError("Skip or answer, not both")
        if now < deadline and first_try is None and not skipped:
            return False
        if first_try is not None and type(first_try) is not bool:
            raise ValueError("Expected bool or None")
        y = int(now < deadline and first_try is True)  # deadline exclusive
        self.offered[a] += 1
        self.timely[a] += int(now < deadline and first_try is not None)
        self.correct[a] += y
        d = 2 * (a - p) * (2 * y - 1)
        self.recent = RHO * self.recent + d
        self.log_for += log1p(BET * d)
        self.log_against += log1p(-BET * d)
        self.crossed_for |= self.log_for >= BOUNDARY
        self.crossed_against |= self.log_against >= BOUNDARY
        self.paused |= self.crossed_against
        self.n += 1
        self.pending = None
        return True
