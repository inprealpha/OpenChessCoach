"""Small, noncausal teaching memory for one protected-queen exercise family.

The caller owns trusted verification and retention. This function receives
only records the player currently permits, never text, FENs or raw games.
"""
from dataclasses import dataclass
from typing import Literal

Step = Literal["try", "ask_defender", "worked_line", "contrast", "fade", "defer"]


@dataclass(frozen=True)
class Evidence:
    event_id: str
    novelty_group: str  # shared by mirrors, transpositions and close variants
    day: int
    first_ok: bool | None  # None covers missing, invalid or already assisted
    after_cue_ok: bool | None = None
    negative: bool = False  # e.g. disprove an attractive but unsound check


@dataclass(frozen=True)
class Plan:
    step: Step
    evidence: tuple[str, ...] = ()


def next_step(records: list[Evidence], today: int, *, coaching_safe: bool,
              request: Step | None = None) -> Plan:
    """Return a reversible suggestion for this exercise family only."""
    if not coaching_safe:
        return Plan("defer")
    if request in ("try", "ask_defender", "worked_line", "contrast", "fade", "defer"):
        return Plan(request)
    # First valid observation from each novelty group can support transfer.
    # A fresh counterexample remains useful even when it shares a board group.
    unique: dict[str, Evidence] = {}
    fresh = sorted((r for r in records
                    if 0 <= today-r.day <= 42 and type(r.first_ok) is bool),
                   key=lambda r: r.day)
    if not fresh:
        return Plan("try")
    last = fresh[-1]
    if not last.first_ok:
        if last.negative:
            return Plan("contrast", (last.event_id,))
        if last.after_cue_ok is True:
            return Plan("ask_defender", (last.event_id,))
        if last.after_cue_ok is False:
            return Plan("worked_line", (last.event_id,))
        return Plan("ask_defender", (last.event_id,))
    # A later error supersedes earlier evidence of fluent transfer.
    for r in fresh:
        if not r.first_ok:
            unique.clear()
        else:
            unique.setdefault(r.novelty_group, r)
    for u in unique.values():
        for v in unique.values():
            if v.day-u.day >= 7 and u.negative != v.negative:
                return Plan("fade", (u.event_id, v.event_id))
    return Plan("try", (last.event_id,))
