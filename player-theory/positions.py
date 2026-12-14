"""Chess witnesses. Every trial is a legal move and a *proposed* immediate recapture."""

from dataclasses import dataclass
import hashlib, json
from pathlib import Path
import chess

ROOT = Path(__file__).resolve().parent
KINDS = ("steady", "free", "uncover", "release", "take_pinner", "discovered")


def key(value):
    return hashlib.sha256(str(value).encode()).hexdigest()[:16]


def after(board, move):
    result = board.copy(stack=False)
    result.push(move)
    return result


def capture(board, square, target):
    prom = (
        chess.QUEEN
        if board.piece_type_at(square) == chess.PAWN and chess.square_rank(target) in [0, 7]
        else None
    )
    return chess.Move(square, target, promotion=prom)


def describe(b, m, d, allow_terminal=False):
    """Explicit contracts prevent attacking squares, pins and legal captures being conflated."""
    if not b.is_legal(m) or b.is_castling(m) or b.is_en_passant(m) or m.promotion:
        return None
    if b.piece_type_at(m.from_square) == chess.KING or b.piece_type_at(d) == chess.KING:
        return None
    if d not in b.attackers(not b.turn, m.to_square):
        return None
    c = after(b, m)
    reply = capture(c, d, m.to_square)
    if not c.is_pseudo_legal(reply) or reply.promotion:
        return None
    old = b.is_pinned(c.turn, d)
    new = c.is_pinned(c.turn, d)
    valid = c.is_legal(reply)
    outcome = (old, new, valid)
    kind = {
        (True, True, False): "steady",
        (False, False, True): "free",
        (False, True, False): "uncover",
        (True, False, True): "release",
        (False, True, True): "take_pinner",
        (False, False, False): "discovered",
    }.get(outcome)
    if not kind or (not allow_terminal and (c.is_checkmate() or c.is_stalemate())):
        return None
    if kind == "uncover" and (
        m.from_square not in c.pin(c.turn, d) or m.to_square in c.pin(c.turn, d)
    ):
        return None
    if kind == "take_pinner" and m.to_square not in c.pin(c.turn, d):
        return None
    if kind == "discovered" and not (set(c.checkers()) - {m.to_square}):
        return None
    return (
        kind,
        valid,
        old,
        new,
        c.is_check(),
        b.is_capture(m),
        b.piece_type_at(m.from_square),
        b.piece_type_at(d),
        b.turn,
        m.to_square in b.pin(c.turn, d) if old else False,
        m.to_square in c.pin(c.turn, d) if new else False,
    )


@dataclass(frozen=True)
class Trial:
    game: str
    fen: str
    move: str
    defender: str
    source: str
    ply: int
    split: str
    kind: str
    yes: bool
    old: bool
    new: bool
    check: bool
    takes: bool
    role: int
    defender_role: int
    turn: bool
    in_old_ray: bool
    in_new_ray: bool

    @property
    def id(self):
        return key((self.fen, self.move, self.defender))

    @property
    def reply(self):
        return self.defender + self.move[2:4]

    @property
    def post(self):
        return after(chess.Board(self.fen), chess.Move.from_uci(self.move)).fen()


def trial(record):
    board = chess.Board(record["fen"])
    assert board.is_valid() and not board.is_game_over()
    facts = describe(
        board, chess.Move.from_uci(record["move"]), chess.parse_square(record["defender"])
    )
    assert facts is not None
    return Trial(
        *[record[k] for k in ("game", "fen", "move", "defender", "source", "ply", "split")], *facts
    )


def load():
    rows = [trial(row) for row in json.loads((ROOT / "cases.json").read_text())]
    assert len({t.game for t in rows}) == len(rows)
    assert len({t.fen.split()[0] for t in rows}) == len(rows)
    assert len({t.post.split()[0] for t in rows}) == len(rows)
    return rows


def came_from(sans):
    b = chess.Board()
    for step in sans.split():
        b.push_san(step)
    return b


def twin(queen=True):
    b = came_from("e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 " + ("Qe2" if queen else "Bd3") + " Ngf6")
    m = b.parse_san("Nd6+")
    c = after(b, m)
    reply = chess.Move.from_uci("e7d6")
    assert c.is_checkmate() == queen and c.is_legal(reply) != queen
    return b, m, c


def game_witness(text, white):
    """Return a changing-pin example from the first private game, without recording it."""
    import io
    import chess.pgn

    game = chess.pgn.read_game(io.StringIO(text))
    if not game or game.errors:
        raise ValueError("Cannot parse the supplied game")
    b = game.board()
    for ply, m in enumerate(game.mainline_moves(), 1):
        if b.turn == white:
            for d in b.attackers(not b.turn, m.to_square):
                facts = describe(b, m, d, allow_terminal=True)
                if facts and facts[0] in ("uncover", "release"):
                    return Trial(
                        "private",
                        b.fen(),
                        m.uci(),
                        chess.square_name(d),
                        "review",
                        ply,
                        "review",
                        *facts
                    )
        b.push(m)
    return None
