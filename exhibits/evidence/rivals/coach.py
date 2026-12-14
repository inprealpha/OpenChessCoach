"""Offline research agent. No engine, network or LLM calls on the interactive path."""

from dataclasses import dataclass
from functools import lru_cache
import math, random

HYPOTHESES = (
    "legal",
    "old_flag",
    "old_line",
    "new_flag",
    "miss_pin",
    "miss_check",
    "yes",
    "no",
    "unsure",
)
PRIOR = (0.38, 0.10, 0.07, 0.10, 0.08, 0.08, 0.05, 0.04, 0.10)
ERROR = 0.12
TTL = 120
CLAIM_BOOST = 1.5


def normalize(values):
    total = sum(values)
    return tuple(x / total for x in values)


def mix(a, b, share_b):
    return tuple((1 - share_b) * x + share_b * y for x, y in zip(a, b))


def rules(t):
    # Predictions of an answer, not a diagnosis. Independent check defeats a geometric recapture.
    no_second_check = t.kind != "discovered"
    return (
        t.yes,
        no_second_check and not t.old,
        no_second_check and (not t.old or t.in_old_ray),
        no_second_check and not t.new,
        no_second_check,
        not t.new or t.in_new_ray,
        True,
        False,
        None,
    )


@lru_cache(maxsize=1024)
def predictions(t):
    return tuple(0.5 if answer is None else 1 - ERROR if answer else ERROR for answer in rules(t))


def probability(w, q):
    return sum(x * y for x, y in zip(w, q))


def revise(w, q, answer):
    return normalize([x * (p if answer else 1 - p) for x, p in zip(w, q)])


def entropy(p):
    return -p * math.log2(p) - (1 - p) * math.log2(1 - p)


def gain(w, q):
    return entropy(probability(w, q)) - sum(x * entropy(p) for x, p in zip(w, q))


def elapsed(w, days, half_life):
    return mix(w, PRIOR, 1 - 2 ** (-days / half_life)) if half_life and days else w


def rank(w):
    return sorted(zip(HYPOTHESES, w), key=lambda r: -r[1])


@dataclass(frozen=True)
class Event:
    day: int
    mode: str
    item: str
    value: bool


class Memory:
    """One player's opt-in, answer-only memory. All derivatives are replayed."""

    def __init__(self, rows):
        self.rows = {r.id: r for r in rows}
        self.events = []

    def record(self, event):
        if (
            not isinstance(event, Event)
            or type(event.day) != int
            or event.day < 0
            or type(event.value) != bool
        ):
            raise ValueError("Invalid event")
        if self.events and self.events[-1].day > event.day:
            raise ValueError("Events must be chronological")
        if event.mode == "claim":
            if event.item not in HYPOTHESES or not event.value:
                raise ValueError("Unsupported claim")
        elif event.mode in (
            "before",
            "after",
            "choice",
            "skip",
            "verify",
            "imagine",
            "visual",
            "transfer",
        ):
            if event.item not in self.rows:
                raise ValueError("Unknown case")
            if any(e.item == event.item for e in self.events):
                raise ValueError("Previously exposed trial")
        else:
            raise ValueError("Unknown event mode")
        self.events.append(event)

    def forget(self, item):
        self.events = [e for e in self.events if e.item != item]

    def expire(self, day):
        self.events = [e for e in self.events if day - e.day < TTL]

    def before(self, day):
        return [
            (self.rows[e.item], e.value)
            for e in self.events
            if e.mode in ("before", "transfer") and 0 <= day - e.day < TTL
        ]

    def belief(self, day, half_life=14, claims="bounded"):
        weight, prev, claim = PRIOR, None, None
        for e in self.events:
            if e.day > day or day - e.day >= TTL:
                continue
            if e.mode == "claim":
                claim = e
            if e.mode not in ("before", "transfer"):
                continue
            if prev is not None:
                weight = elapsed(weight, e.day - prev, half_life)
            weight = revise(weight, predictions(self.rows[e.item]), e.value)
            prev = e.day
        if prev is not None:
            weight = elapsed(weight, day - prev, half_life)
        if claim and claims != "ignore":
            # At most one claim, no matter how often it was said. A strong version is an ablation only.
            cap = CLAIM_BOOST if claims == "bounded" else 100
            boost = 1 + (cap - 1) * 2 ** (-(day - claim.day) / 14)
            weight = normalize(
                [p * (boost if h == claim.item else 1) for p, h in zip(weight, HYPOTHESES)]
            )
        return weight

    def ask(self, day, rng=None):
        rng = rng or random.SystemRandom()
        used = {e.item for e in self.events}
        avail = [t for item, t in self.rows.items() if t.split == "pool" and item not in used]
        if not avail:
            return None
        w = self.belief(day)
        # Collect unchanged positive and negative controls before releasing an interpretation.
        evidence = self.before(day)
        if len(evidence) >= 4 and rank(w)[0][0] in ("old_flag", "old_line") and rank(w)[0][1] > 0.6:
            for kind in ("steady", "free"):
                controls = [t for t in avail if t.kind == kind]
                if controls and not any(t.kind == kind for t, y in evidence):
                    return rng.choice(controls)
        return choose(w, avail, rng)

    def preliminary(self, day):
        """Deliberately weaker direct-release rule for the ablation. Never used to advise a player."""
        evidence = self.before(day)
        weight = self.belief(day, claims="ignore")
        # Require recurring errors of *both signs* and stable positive/negative controls.
        rows = lambda kind: [(t, y) for t, y in evidence if t.kind == kind]

        def hits(kind):
            return sum(t.yes == y for t, y in rows(kind))

        opens = sum(y for t, y in rows("uncover"))
        frees = sum(not y for t, y in rows("release"))
        if (
            weight[1] + weight[2] < 0.80
            or opens < 2
            or frees < 2
            or not hits("free")
            or not hits("steady")
            or len(evidence) < 6
        ):
            return None
        return dict(
            opened=[opens, len(rows("uncover"))],
            released=[frees, len(rows("release"))],
            controls=[hits("free") + hits("steady"), len(rows("steady")) + len(rows("free"))],
            next_test="On fresh boards, randomize whether the resulting position is visible. "
            "Keep assisted outcomes separate. Withdraw the display recommendation "
            "if the predicted benefit fails to recur.",
        )

    def candidate(self, day):
        evidence = self.before(day)
        w = self.belief(day, claims="ignore")
        return (
            len(evidence) >= 6
            and w[1] + w[2] >= 0.70
            and all(
                any(t.kind == k and t.yes == y for t, y in evidence) for k in ("free", "steady")
            )
            and all(any(t.kind == k for t, y in evidence) for k in ("uncover", "release"))
        )

    def recent(self, day, modes):
        return [
            (self.rows[e.item], e.value, e.mode)
            for e in self.events
            if e.mode in modes and 0 <= day - e.day < 14
        ]

    def finding(self, day):
        if not self.candidate(day):
            return None
        checks = self.recent(day, ("verify",))
        required = {
            (kind, turn, pawn)
            for kind in ("uncover", "release")
            for turn in (True, False)
            for pawn in (True, False)
        }
        actual = {
            (t.kind, t.turn, t.defender_role == 1) for t, y, mode in checks if not t.in_old_ray
        }
        errors = sum(y != t.yes for t, y, mode in checks)
        if len(checks) != 8 or actual != required or errors < 7:
            return None
        controls = [t.yes == y for t, y in self.before(day) if t.kind in ("steady", "free")]
        return dict(
            matches=errors, total=8, control_hits=sum(controls), control_total=len(controls)
        )

    def effect(self, day):
        if not self.finding(day):
            return None
        pairs = self.recent(day, ("imagine", "visual"))
        if len(pairs) != 16:
            return None
        differences = []
        for i in range(0, 16, 2):
            pair = pairs[i : i + 2]
            values = {mode: int(y == t.yes) for t, y, mode in pair}
            if len(values) != 2 or pair[0][0].kind != pair[1][0].kind:
                return None
            differences.append(values["visual"] - values["imagine"])
        return assess_display(differences)

    def follow_up(self, day, respond, rng=None, allow_display=False):
        """One fresh challenge. A separate randomized display comparison requires opt-in."""
        rng = rng or random.SystemRandom()
        if not self.candidate(day):
            return
        used = {e.item for e in self.events}
        fresh = [t for k, t in self.rows.items() if t.split == "test" and k not in used]
        if not self.recent(day, ("verify",)):
            batch = challenge(fresh, rng)
            for t in batch:
                value = respond(t, False)
                self.record(
                    Event(day, "verify" if value is not None else "skip", t.id, bool(value))
                )
                if value is None:
                    return
                fresh.remove(t)
        if not allow_display or not self.finding(day) or self.recent(day, ("imagine", "visual")):
            return
        for before, after in paired_boards(fresh, rng):
            order = [(before, "imagine"), (after, "visual")]
            rng.shuffle(order)
            for t, mode in order:
                value = respond(t, mode == "visual")
                self.record(Event(day, mode if value is not None else "skip", t.id, bool(value)))
                if value is None:
                    return

    def transfer(self, day, respond, rng=None):
        """Fresh, unaided decisions at least a week later. These update the original belief."""
        rng = rng or random.SystemRandom()
        latest = max((e.day for e in self.events if e.mode in ("visual", "imagine")), default=None)
        if (
            latest is None
            or day - latest < 7
            or self.recent(day, ("transfer",))
            or len(self.recent(day, ("visual", "imagine"))) != 16
        ):
            return None
        used = {e.item for e in self.events}
        batch = []
        for kind in ("uncover", "release"):
            available = [
                t
                for key, t in self.rows.items()
                if t.split == "test" and t.kind == kind and key not in used
            ]
            if len(available) < 4:
                return None
            batch.extend(rng.sample(available, 4))
        rng.shuffle(batch)
        hits = 0
        for t in batch:
            y = respond(t, False)
            self.record(Event(day, "transfer" if y is not None else "skip", t.id, bool(y)))
            if y is None:
                return None
            hits += int(y == t.yes)
        return hits


def challenge(fresh, rng):
    batch = []
    for kind in ("uncover", "release"):
        for turn in (True, False):
            for pawn in (True, False):
                options = [
                    t
                    for t in fresh
                    if t.kind == kind
                    and t.turn == turn
                    and (t.defender_role == 1) == pawn
                    and not t.in_old_ray
                ]
                if not options:
                    return []
                batch.append(rng.choice(options))
    rng.shuffle(batch)
    return batch


def paired_boards(fresh, rng):
    blocks = [[], []]
    for kind in ("uncover", "release"):
        options = [t for t in fresh if t.kind == kind]
        if len(options) < 8:
            return []
        rows = rng.sample(options, 8)
        for i in range(4):
            a, b = rows[2 * i : 2 * i + 2]
            if rng.randrange(2):
                a, b = b, a
            blocks[i // 2].append((a, b))
    for block in blocks:
        rng.shuffle(block)
    # Two independent blocks of four pairs, mixed order within each.
    return blocks[0] + blocks[1]


def assess_display(differences):
    if len(differences) != 8 or any(d not in (-1, 0, 1) for d in differences):
        raise ValueError("Eight binary pair differences required")
    n = sum(d != 0 for d in differences)
    k = differences.count(1)
    tail = sum(math.comb(n, j) for j in range(k, n + 1)) * 2 ** (-n)
    recommend = tail <= 0.05 and min(sum(differences[:4]), sum(differences[4:])) > 0
    return dict(lift=sum(differences) / 8, p=tail, recommend=recommend)


def choose(w, available, rng):
    by_prediction = {}
    for t in available:
        by_prediction.setdefault(predictions(t), []).append(t)
    if not by_prediction:
        return None
    best = max(by_prediction, key=lambda q: (gain(w, q), rng.random()))
    return rng.choice(by_prediction[best])
