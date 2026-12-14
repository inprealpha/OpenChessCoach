"""Tiny opt-in local review. These exercises test board reading, not game results."""
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
import json
from tempfile import NamedTemporaryFile
import re
from geometry import after, board, mates, parse, replies


@dataclass(frozen=True)
class Card:
    family: str
    fen: str
    plan: str
    check: str

    def position(self):
        b = board(self.fen)
        p = after(b, parse(b, self.plan))
        q = after(p, parse(p, self.check))
        if not q.is_check():
            raise ValueError("This card does not give check")
        return p, q

    def prompt(self):
        # Omit the result marker. The learner supplies the answer.
        return f"After {self.plan} {self.check.rstrip('+#')}, name one legal reply or say mate."


CARDS = (
    Card("knight-c7", "2k4r/1p1p4/2p5/1N6/8/8/7Q/4R1K1 b - - 0 1", "Rxh2", "Re8"),
    Card("corner-a2", "3r2k1/2b3pp/7q/8/8/P7/1PP5/1K5R w - - 0 1", "Rxh6", "Rd1"),
    Card("knight-f2", "3r2k1/6pp/1q6/8/8/5P1n/4P1P1/1R3K2 w - - 0 1", "Rxb6", "Rd1"),
    Card("block-g8", "1r5k/6pp/8/3b4/8/1Q6/1B6/5RK1 b - - 0 1", "Rxb3", "Rf8"),
)


class Notebook:
    def __init__(self, path=None):
        self.path = Path(path) if path else None
        self.rows = {}
        if self.path and self.path.exists():
            record = json.loads(self.path.read_text())
            if not isinstance(record, dict) or record.get("format") != "chess-probes-v1" or not isinstance(record.get("rows"), dict):
                raise ValueError("Unknown notebook")
            self.rows = record["rows"]

    def save(self):
        if self.path:
            with NamedTemporaryFile("w", dir=self.path.parent, delete=False) as f:
                json.dump(dict(format="chess-probes-v1", rows=self.rows), f, indent=2)
            Path(f.name).replace(self.path)

    def try_card(self, card, session, answer, first_reply=None, hinted=False):
        """Count the first exposure once. A hint, skip or unknown move is practice."""
        p, q = card.position()
        if not session.strip():
            raise ValueError("Pass a session label")
        answer = answer.strip()
        if answer.lower() == "mate":
            correct = q.is_checkmate()
        elif re.fullmatch(r"K[a-h][1-8]", answer):
            correct = answer in {s.rstrip("+#") for s in replies(q)}
        else:
            try:
                parse(q, answer)
                correct = True
            except ValueError:
                correct = None
        scan = "unasked"
        if first_reply and mates(p):
            try:
                scan = "named" if parse(p, first_reply) in mates(p) else "other-legal"
            except ValueError:
                scan = "unknown"
        fact = "This is mate." if q.is_checkmate() else f"{replies(q)[0]} works."
        if card.family in self.rows:
            return f"{fact} Repeat for practice only."
        score = "practice" if hinted or correct is None else "hit" if correct else "miss"
        self.rows[card.family] = dict(
            session=sha256(session.encode()).hexdigest()[:16], outcome=score,
            case="mate" if q.is_checkmate() else "escape",
            scan=scan if score != "practice" else "unscored",
        )
        self.save()
        return f"{fact} " + dict(hit="You found it.", miss="Check the available replies.",
                                  practice="Practice only.")[score]

    def summary(self):
        live = [r for r in self.rows.values() if r["outcome"] != "practice"]
        if not live:
            return "No unaided answer yet."
        # A later fresh exercise can contradict the suggestion. Never erase history.
        latest = {r["case"]: r for r in live}
        if any(r["outcome"] == "miss" for r in latest.values()):
            return "On a new board, name a legal reply or explain why every reply fails."
        scans = [r["scan"] for r in live if r["scan"] in {"named", "other-legal"}]
        if scans and scans[-1] == "other-legal":
            return "You found mate when given the check. Next, try spotting the check yourself."
        if len({r["session"] for r in latest.values()}) > 1 and len(latest) == 2:
            history = "The earlier miss didn't repeat. " if any(r["outcome"] == "miss" for r in live) else ""
            return history + "You solved both a mate and an escape across sessions. Try a fresh game position next."
        return "Try a fresh position in a later session."
