"""Answer conditional questions about the option to execute a plan one turn later.

Stockfish sees legal root-move groups. The engine never labels an intention.
"""
from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
import os

import chess
import chess.engine

sq = chess.square_name
file_of, rank_of = chess.square_file, chess.square_rank
MATE = 1_000_000  # ordering sentinel only. No mate is quoted as a centipawn score.
INF = 2 * MATE
DEFAULT_SF = os.environ.get("STOCKFISH", "stockfish")


def digest(*values):
    return sha256("|".join(map(str, values)).encode()).hexdigest()


def quiet(b, m):
    return not b.is_capture(m) and not b.gives_check(m) and not m.promotion


def replay(prefix):
    b = chess.Board()
    for u in prefix.split():
        if not b.push_uci(u):
            raise ValueError("A null move is not part of a legal history")
    return b


def relative_rank(s, color):
    return rank_of(s) + 1 if color else 8 - rank_of(s)


def pawn_sources(b, target, color):
    """Over-approximate which pawns of color can ever attack target as pawns.

    At least one rank of progress per file change, including captures and
    en passant. Ignore obstacles and scarcity of captures. This can prove a
    negative. A nonempty set alone is never evidence of a legal route.
    """
    origins = chess.SquareSet(chess.BB_PAWN_ATTACKS[not color][target])
    origins &= ~chess.BB_BACKRANKS & chess.BB_ALL
    def conceivable(s, t):
        dr = relative_rank(t, color) - relative_rank(s, color)
        return dr >= abs(file_of(t) - file_of(s))
    return {s: tuple(t for t in origins if conceivable(s, t))
            for s in b.pieces(chess.PAWN, color) if any(conceivable(s, t) for t in origins)}


def pawn_challenges(b, target):
    """Legal replies putting a pawn on a square attacking target, or taking there."""
    for q in b.legal_moves:
        if b.piece_type_at(q.from_square) != chess.PAWN:
            continue
        if (q.to_square == target and b.is_capture(q)) or (not q.promotion and
            chess.BB_PAWN_ATTACKS[b.turn][q.to_square] & chess.BB_SQUARES[target]):
            yield q


def passed_pawn(b, s):
    return not any(abs(file_of(p) - file_of(s)) <= 1 and
                   relative_rank(p, b.turn) > relative_rank(s, b.turn)
                   for p in b.pieces(chess.PAWN, not b.turn))


@dataclass(frozen=True)
class Goal:
    kind: str
    src: int
    dst: int
    piece: int

    def label(self):
        s, t = sq(self.src), sq(self.dst)
        if self.kind == "castle":
            return "castle " + ("kingside" if file_of(self.dst) == 6 else "queenside")
        if self.kind == "file":
            return f"make a rook move to the {t[0]}-file"
        if self.kind == "post":
            return f"land a knight on {t}"
        if self.kind == "develop":
            return f"move the {s} {chess.piece_name(self.piece)} off the back rank"
        if self.kind == "stay":
            return f"keep the {s} {chess.piece_name(self.piece)} on {s}"
        return f"play {s}–{t} in one move"

    def holds(self, b, m):
        """b is the actor-to-move decision just before testing m, after q."""
        src, dst = m.from_square, m.to_square
        t = b.piece_type_at(src)
        if self.kind == "file":
            return t == chess.ROOK and file_of(dst) == file_of(self.dst)
        if self.kind == "post":
            return t == chess.KNIGHT and dst == self.dst
        if self.kind == "develop":
            return src == self.src and t == self.piece and relative_rank(dst, b.turn) > 1
        if self.kind == "stay":
            if b.piece_at(self.src) != chess.Piece(self.piece, b.turn) or src == self.src:
                return False
            if self.piece == chess.ROOK and b.is_castling(m):
                corner = chess.H1 if b.is_kingside_castling(m) else chess.A1
                return self.src != (corner if b.turn else chess.square_mirror(corner))
            return True
        if self.kind == "castle":
            return dst == self.dst and b.is_castling(m)
        if self.kind in ("lever", "passed", "space", "advance"):
            return src == self.src and dst == self.dst and t == chess.PAWN
        raise ValueError(f"Unknown goal {self.kind}")


def propose(b, m):
    """Recognize a narrow, observable step, conditional on player confirmation."""
    s, t = m.from_square, m.to_square
    p = b.piece_type_at(s)
    if not quiet(b, m):
        return None
    kind = None
    if b.is_castling(m):
        kind = "castle"
    elif p == chess.PAWN:
        if chess.BB_PAWN_ATTACKS[b.turn][t] & b.pawns & b.occupied_co[not b.turn]:
            kind = "lever"
        elif relative_rank(t, b.turn) >= 4 and passed_pawn(b, s):
            kind = "passed"
        elif relative_rank(t, b.turn) in (4, 5) and 2 <= file_of(t) <= 5:
            kind = "space"
    elif p == chess.KNIGHT and 1 <= file_of(t) <= 6 and relative_rank(t, b.turn) >= 4:
        kind = "post"
    elif p == chess.ROOK:
        col = chess.BB_FILES[file_of(t)]
        if not (col & b.occupied_co[b.turn] & (b.pawns | b.rooks)):
            kind = "file"
    if not kind and p in (chess.BISHOP, chess.KNIGHT) and relative_rank(s, b.turn) == 1 and relative_rank(t, b.turn) > 1:
        kind = "develop"
    return Goal(kind, s, t, p) if kind else None


def groups(b, goal):
    keep, release = [], []
    for m in b.legal_moves:
        (keep if goal.holds(b, m) else release).append(m)
    return keep, release


class Engine:
    """One deterministic cold UCI search per root set, bounded by nodes."""
    def __init__(self, path=DEFAULT_SF):
        self.engine = chess.engine.SimpleEngine.popen_uci(path)
        self.engine.configure({"Hash": 4, "Threads": 1})
        self.nodes, self.calls, self.bounds = 0, 0, 0

    def close(self):
        self.engine.quit()

    def search(self, b, nodes, moves=None, k=1, pvlen=1):
        if moves is not None and not moves:
            return []
        # A node cutoff often interrupts an aspiration-window search. The
        # latest UCI number may then be merely a bound. Keep the last depth
        # with a complete, unbounded set of PVs, even in the skim.
        required = min(k, len(moves) if moves is not None else b.legal_moves.count())
        self.calls += 1
        last, batch, used, final_bound = None, [], 0, False
        with self.engine.analysis(b, chess.engine.Limit(nodes=nodes), root_moves=moves,
                                  game=object(), multipv=required) as stream:
            for info in stream:
                used = max(used, info.get("nodes", 0))
                if "score" not in info or not info.get("pv"):
                    continue
                rank = info.get("multipv", 1)
                final_bound = bool(info.get("lowerbound") or info.get("upperbound"))
                if rank == 1:
                    batch = []
                if final_bound or rank != len(batch)+1:
                    continue
                if batch and info["depth"] != batch[0]["depth"]:
                    continue
                batch.append(info)
                if len(batch) == required and len({x["pv"][0] for x in batch}) == required:
                    last = batch
        self.nodes += used
        self.bounds += int(final_bound)
        if last is None:
            raise ValueError(f"No complete unbounded PV set at {b.fen()}")
        rows = []
        for info in last:
            cp = info["score"].pov(b.turn).score(mate_score=MATE)
            if moves is not None and info["pv"][0] not in moves:
                raise ValueError("Engine returned a move outside the requested group")
            rows.append([cp, " ".join(m.uci() for m in info["pv"][:pvlen]), info["depth"]])
        return rows


def solve(b, goal, engine, nodes, replies=None, pvlen=1):
    """b is after the actor's proposal, opponent to move. Preserve history."""
    if b.is_game_over():
        raise ValueError("No live opponent decision")
    costs = {}
    for q in list(b.legal_moves) if replies is None else replies:
        if q not in b.legal_moves:
            raise ValueError("Illegal reply")
        b.push(q)
        try:
            if b.is_game_over():
                # No next actor turn. The goal question is undefined for this case.
                raise ValueError("Terminal reply " + q.uci())
            keep, release = groups(b, goal)
            def run(move_set):
                return engine.search(b, nodes, move_set, pvlen=pvlen)[0] if move_set else None
            costs[q.uci()] = [run(keep), run(release)]
        finally:
            b.pop()
    return costs


def values(pair):
    k, r = (row[0] if row else -INF for row in pair)
    return k, r, max(k, r)


def ordinary(rows):
    return sorted(rows, key=lambda q: (values(rows[q])[2], q))


def price(rows, limit=100, anchor=None):
    """Return premium, witness, adversary opportunity cost, reference value.

    anchor=None computes the self-contained estimate from only supplied rows.
    With external anchor, the lower bound may be 0 without any visible witness.
    """
    if not rows or limit < 0:
        raise ValueError("Need a nonempty reply set and nonnegative exit cost")
    v = min(values(row)[2] for row in rows.values()) if anchor is None else anchor
    def score(q):
        k, _, u = values(rows[q])
        return (min(limit, u-k) - (u-v), -u, q)
    raw, neg_u, q = max(score(q) for q in rows)
    return max(raw, 0), q, -neg_u - v, v


def shortlist(rows, size=4, limit=100):
    """Alternate ordinary and goal-specific witnesses without duplicating replies."""
    defense = ordinary(rows)
    # Keep signed values before clipping. With anchor zero, winning roots can all
    # hit the clip even when their relative differences are important.
    def rank(q):
        k, _, u = values(rows[q])
        return u - min(limit, u-k), u, q
    probes = sorted(rows, key=rank)
    selected = []
    for i in range(min(size, len(rows))):
        order = probes if i % 2 else defense
        selected.append(next(q for q in order if q not in selected))
    return selected


@dataclass(frozen=True)
class HoldSquare:
    """An exact test over a complete extra turn.

    Through the opponent's next two moves, retain the original occupant.
    With a backup, the first capture can instead be met from that square.
    If already captured by q, our next move MUST be that recapture. On a
    later capture the recapture need only be legal. Nothing is promised
    after the first recapture. Taking may be unsound.
    """
    target: int
    unit: int
    backup: int | None = None

    def holds(self, b, m):
        if self.unit in (chess.KING, chess.PAWN):
            raise ValueError("HoldSquare only supports nonroyal, nonpawn units")
        actor = b.turn
        if b.piece_at(self.target) != chess.Piece(self.unit, actor):
            return (self.backup is not None and b.color_at(self.target) == (not actor)
                    and m.from_square == self.backup and m.to_square == self.target)
        if m.from_square == self.target:
            return False
        b.push(m)
        try:
            if b.piece_at(self.target) != chess.Piece(self.unit, actor):
                return False
            if b.is_game_over():
                return True
            for capture in list(b.generate_legal_moves(to_mask=chess.BB_SQUARES[self.target])):
                if self.backup is None:
                    return False
                b.push(capture)
                try:
                    if not any(b.generate_legal_moves(from_mask=chess.BB_SQUARES[self.backup],
                                                      to_mask=chess.BB_SQUARES[self.target])):
                        return False
                finally:
                    b.pop()
            return True
        finally:
            b.pop()


def partitions(b, goals):
    """Partition moves by their vector of obligations. Support nested plans."""
    buckets = {}
    goals = tuple(goals)
    for m in list(b.legal_moves):
        signature = tuple(g.holds(b, m) for g in goals)
        buckets.setdefault(signature, []).append(m)
    return buckets


def project(buckets, index):
    """Best continuation for doing/declining this goal from shared estimates."""
    return [max((row for sig, row in buckets.items() if sig[index] == outcome),
                key=lambda row:row[0], default=None) for outcome in (True,False)]


def solve_together(b, goals, engine, nodes, replies=None, pvlen=1):
    """Evaluate overlapping goals with one consistent ordinary value per reply."""
    costs = {name: {} for name in goals}
    if b.is_game_over():
        raise ValueError("No live opponent decision")
    for q in list(b.legal_moves) if replies is None else replies:
        if q not in b.legal_moves:
            raise ValueError("Illegal reply")
        b.push(q)
        try:
            if b.is_game_over():
                raise ValueError("Terminal reply " + q.uci())
            scores = {
                signature: engine.search(b, nodes, moves, pvlen=pvlen)[0]
                for signature, moves in partitions(b, goals.values()).items()
            }
            for index, name in enumerate(goals):
                costs[name][q.uci()] = project(scores, index)
        finally:
            b.pop()
    return costs


@dataclass(frozen=True)
class AnyHomeMinor:
    """Alternative when the exact identity of a home minor does not matter."""
    def holds(self, b, m):
        return (b.piece_type_at(m.from_square) in (chess.BISHOP, chess.KNIGHT) and
                relative_rank(m.from_square, b.turn) == 1 and relative_rank(m.to_square, b.turn) > 1)


@dataclass(frozen=True)
class Contact:
    """Advance as proposed, still attacking an opposing pawn at the old target."""
    push: Goal
    original_targets: int

    def holds(self, b, m):
        return self.push.holds(b, m) and bool(self.original_targets & b.pawns & b.occupied_co[not b.turn])


def least_cost_reply(rows, margin=50):
    """Minimum opponent concession needed to put G below v by margin.

    If a witness exists, T(L) reaches margin exactly when L is at least
    margin plus the concession. The result needs no exit-cost preference.
    """
    if margin <= 0 or not rows:
        raise ValueError("A positive margin and nonempty reply set are required")
    v = min(values(p)[2] for p in rows.values())
    offers = []
    for q, pair in rows.items():
        k, r, u = values(pair)
        if k <= v - margin:
            offers.append((u - v, q))
    return min(offers, default=None)


@dataclass(frozen=True)
class ExactStep:
    """An explicit player proposal, possibly enabled by their first move."""
    move: chess.Move
    piece: int

    def holds(self, b, m):
        return m == self.move and b.piece_type_at(m.from_square) == self.piece
