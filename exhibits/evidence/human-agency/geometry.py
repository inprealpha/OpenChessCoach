"""Local exact chess tools. A proposed line is a question, never an assertion."""
from dataclasses import dataclass
from hashlib import sha256
import re
import chess

ROOT = "1b2r1k1/q4ppp/8/2Q5/8/2N4P/5PP1/R5K1 w - - 1 2"


def board(fen):
    b = chess.Board(fen)
    if not b.is_valid():
        raise ValueError("Invalid starting position")
    return b


def key(b):
    return sha256(b.fen().encode()).hexdigest()[:20]


def after(b, move):
    c = b.copy(stack=False)
    if not c.is_legal(move):
        raise ValueError("Illegal move")
    c.push(move)
    return c


def parse(b, token):
    move = b.parse_san(token)
    if not move or not b.is_legal(move):  # Some SAN parsers accept null moves.
        raise ValueError("Illegal move")
    return move


def mates(b):
    return sorted((m for m in b.legal_moves
                   if b.gives_check(m) and after(b, m).is_checkmate()), key=str)


def replies(b):
    return tuple(sorted(b.san(m) for m in b.legal_moves))


def attack_reason(b, token):
    """Explain a pseudo-legal king step that would land in check."""
    match = re.fullmatch(r"Kx?([a-h][1-8])[+#]?", token)
    if not match:
        return ""
    sq = chess.parse_square(match[1])
    m = chess.Move(b.king(b.turn), sq)
    if not b.is_pseudo_legal(m) or b.is_legal(m):
        return ""
    c = b.copy(stack=False)
    c.push(m)  # Counterfactual step reveals sliding attacks through the vacated square.
    attackers = [chess.piece_name(c.piece_type_at(s)) + " on " + chess.square_name(s)
                 for s in c.attackers(c.turn, sq)]
    return f"The {' and '.join(attackers)} {'attacks' if len(attackers)==1 else 'attack'} {match[1]}." if attackers else ""


@dataclass(frozen=True)
class Finding:
    kind: str
    ply: int
    text: str


def examine(b, line, *, root_id=None):
    """Check the entire proposed line, then surface the earliest relevant fork."""
    if root_id is not None and root_id != key(b):
        return Finding("stale", 0, "The board changed. Recheck the line here.")
    tokens = line.split()
    if not 1 <= len(tokens) <= 16:
        raise ValueError("Supply 1–16 moves in SAN.")
    p, actual, fork = b, [], None
    for i, token in enumerate(tokens, 1):
        try:
            m = parse(p, token)
        except ValueError:
            why = attack_reason(p, token)
            reason = f"{token} is illegal." if why else "I can't verify the next move."
            prefix = (" ".join(actual) + ". ") if actual else ""
            return fork or Finding("unverified", i, (prefix + reason + " " + why).strip())
        san = p.san(m)
        if p.turn != b.turn and not san.endswith("#") and (wins := mates(p)) and not fork:
            side = "White" if p.turn else "Black"
            fork = Finding("deviation", i,
                           f"After {' '.join(actual)}, {side} can play {p.san(wins[0])} instead of {san}.")
        p = after(p, m)
        actual.append(san)
        # A '+' is a claim of check, including mate. A '#' asserts mate.
        if token.endswith("+") and not p.is_check():
            extra = f" The reply {p.san(ms[0])} is mate." if (ms := mates(p)) else ""
            return fork or Finding("not-check", i, f"{san} gives no check.{extra}")
        if token.endswith("#") and not p.is_checkmate():
            outcome = f"Legal responses include {', '.join(replies(p)[:3])}." if p.is_check() else "There is no check."
            return fork or Finding("not-mate", i, f"{' '.join(actual)}. {outcome}")
    if fork:
        return Finding("deviation", fork.ply, "That line is legal. " + fork.text)
    if p.is_checkmate():
        return Finding("mate", len(tokens), f"{' '.join(actual)} is checkmate.")
    if p.is_check():
        return Finding("check", len(tokens), f"{' '.join(actual)}. Legal replies include {', '.join(replies(p)[:3])}.")
    if p.turn != b.turn and (wins := mates(p)):
        return Finding("threat", len(tokens)+1, f"After {' '.join(actual)}, {p.san(wins[0])} is mate.")
    return Finding("legal", len(tokens), f"{' '.join(actual)} is legal.")


@dataclass(frozen=True)
class Repair:
    immediate: str
    conditional: str
    controller: str
    flight: str
    choice_count: int
    prep: str
    recapture: str

    def show(self):
        return (f"{self.immediate} is mate. Try {self.prep} first. If they recapture, {self.conditional}. "
                f"{self.recapture} draws the {self.controller} away from guarding {self.flight}.")


def rescue(b, san):
    """Find a move-order witness. Do not claim the recapture is forced or optimal."""
    plan = parse(b, san)
    if not b.is_capture(plan):
        return None
    direct = after(b, plan)
    threats = mates(direct)
    if not threats:
        return None
    for prep in sorted(b.legal_moves, key=str):
        if prep == plan or prep.to_square != plan.to_square or not b.is_capture(prep):
            continue
        p = after(b, prep)
        if mates(p):
            continue
        for take in sorted(p.legal_moves, key=str):
            if take.to_square != plan.to_square or not p.is_capture(take):
                continue
            q = after(p, take)
            if not q.is_legal(plan):
                continue
            r = after(q, plan)
            if mates(r):
                continue
            for threat in threats:
                if not r.is_legal(threat) or not r.gives_check(threat):
                    continue
                before, now = after(direct, threat), after(r, threat)
                for step in sorted(now.legal_moves, key=str):
                    if step.from_square != now.king(now.turn) or now.is_castling(step):
                        continue
                    sq, origin = step.to_square, take.from_square
                    # Exact geometric witness: the recapturing piece used to cover
                    # this empty square. The same step is now legal on this branch.
                    if before.piece_at(sq) or now.piece_at(sq) or not before.is_pseudo_legal(step):
                        continue
                    if list(before.attackers(not before.turn, sq)) != [origin]:
                        continue
                    controller = chess.piece_name(before.piece_type_at(origin)) + " on " + chess.square_name(origin)
                    return Repair(b.variation_san([plan, threat]),
                                  b.variation_san([prep, take, plan, threat, step]),
                                  controller, chess.square_name(sq), p.legal_moves.count(),
                                  b.san(prep), p.san(take))
    return None


def likely_reply(b, policy):
    """Optional Maia-style ranking for the opponent's move. No skill inference."""
    from math import isfinite
    eligible = [(v, b.san(m)) for m in b.legal_moves
                if type(v := policy.get(m.uci())) in (float, int)
                and isfinite(v) and 0 < v <= 1]
    return max(eligible, default=(0, None))[1]
