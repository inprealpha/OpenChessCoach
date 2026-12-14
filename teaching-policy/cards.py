"""Optional executable chess fixture. Requires chess==1.11.2.

All positions are public examples. None should be a live player's hidden test.
"""
from dataclasses import dataclass

import chess

from policy import FIND, SHOW
from support import Evidence, next_step


@dataclass(frozen=True)
class Card:
    role: str
    fen: str
    mate: str | None
    decoy: str
    legal_replies: tuple[str, ...]


EXAMPLE = Card(
    "example", "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    "h5f7", "c4f7", ("e8e7",))
PRACTICE = Card(
    "practice", "4r1k1/5ppp/8/6Q1/4N3/8/1B3PPP/3R2K1 w - - 0 1",
    "g5g7", "e4f6", ("g8f8", "g8h8"))
PROBE = Card(
    "probe", "6k1/5ppp/5q2/8/2n5/8/PPP5/1K1R1R2 b - - 0 1",
    "f6b2", "c4d2", ("b1a1", "b1c1", "d1d2"))
NEGATIVE = Card(
    "counterexample", "6k1/5ppp/5q2/2n5/8/8/PPP5/1K1R1R2 b - - 0 1",
    None, "f6b2", ("b1b2",))


def order(arm: int) -> tuple[Card, Card]:
    if arm == FIND:
        return PRACTICE, EXAMPLE
    if arm == SHOW:
        return EXAMPLE, PRACTICE
    raise ValueError("unrecognized recipe")


def prove(card: Card) -> tuple[str, int]:
    board = chess.Board(card.fen)
    if not board.is_valid() or board.is_game_over():
        raise ValueError("invalid position")
    moves = list(board.legal_moves)
    mates = []
    for mv in moves:
        board.push(mv)
        if board.is_checkmate():
            mates.append(mv.uci())
        board.pop()
    if mates != ([card.mate] if card.mate else []):
        raise ValueError(f"unexpected mate set in {card.role}")
    board.push_uci(card.decoy)
    replies = sorted(mv.uci() for mv in board.legal_moves)
    if not board.is_check() or replies != sorted(card.legal_replies):
        raise ValueError(f"incorrect decoy proof in {card.role}")
    return card.role, len(moves)


def score_move(card: Card, uci: str) -> bool | None:
    """For a negative card the response is the refutation after the challenge."""
    board = chess.Board(card.fen)
    if card.mate is None:
        board.push_uci(card.decoy)
    try:
        move = board.parse_uci(uci)
    except ValueError:
        return None
    if move not in board.legal_moves:
        return None
    if card.mate is None:
        return move.uci() in card.legal_replies
    board.push(move)
    return board.is_checkmate()


def first_result(card: Card, uci: str, *, assisted: bool = False) -> bool | None:
    return None if assisted else score_move(card, uci)


def demo():
    for card in (EXAMPLE, PRACTICE, PROBE, NEGATIVE):
        print("Verified", *prove(card), "legal moves")
    history = [Evidence("p", "g7", 0, first_result(PRACTICE, "e4f6"),
                        after_cue_ok=score_move(PRACTICE, "g5g7"))]
    print("After the cue", next_step(history, 1, coaching_safe=True))
    history.append(Evidence("t", "b2", 4, first_result(PROBE, "f6b2")))
    print("After fresh transfer", next_step(history, 4, coaching_safe=True))
    # The negative task asks first whether the named check is mate. A wrong
    # affirmative response is disproved by the verified legal reply Kxb2.
    history.append(Evidence("n", "b2", 5, False, negative=True))
    print("After the counterexample", next_step(history, 6, coaching_safe=True))


if __name__ == "__main__":
    demo()
