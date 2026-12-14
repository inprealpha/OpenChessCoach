"""Local adjudication for one narrow question. Is mate in one available?"""

from __future__ import annotations

import chess

VALUES = (0, 1, 3, 3, 5, 9, 0)


def legal_uci(board: chess.Board, token: str) -> chess.Move:
    if not isinstance(token, str):
        raise ValueError("Expected an ordinary UCI move")
    mv = chess.Move.from_uci(token)
    if mv not in board.legal_moves:
        raise ValueError("Unplayable move in the recorded variation")
    return mv


def material(board: chess.Board, side: bool) -> int:
    return sum(
        (
            int(board.pieces_mask(t, side)).bit_count()
            - int(board.pieces_mask(t, not side)).bit_count()
        )
        * VALUES[t]
        for t in range(1, 6)
    )


def slow_mates(board: chess.Board):
    """Independent reference for tests and anything presented to a learner."""
    wins = []
    for move in board.legal_moves:
        board.push(move)
        if board.is_checkmate():
            wins.append(move)
        board.pop()
    return wins


def possible_checks(b: chess.Board):
    """Superset of checking moves on a legal standard position.

    On a normal direct check by a slider, the landing square is on an open
    ray from the other king before the move. A retreat beyond the first
    blocker on the same ray could only work if the blocker itself was
    already checking, which would be an illegal input. Include all sole
    discoverers plus promotions, EP and castling as exceptions.
    """
    us = b.turn
    own = b.occupied_co[us]
    k = b.king(not us)
    occ = b.occupied
    orth = (
        chess.BB_RANK_ATTACKS[k][occ & chess.BB_RANK_MASKS[k]]
        | chess.BB_FILE_ATTACKS[k][occ & chess.BB_FILE_MASKS[k]]
    )
    diag = chess.BB_DIAG_ATTACKS[k][occ & chess.BB_DIAG_MASKS[k]]
    xr = (chess.BB_RANK_ATTACKS[k][0] | chess.BB_FILE_ATTACKS[k][0]) & (b.rooks | b.queens)
    xb = chess.BB_DIAG_ATTACKS[k][0] & (b.bishops | b.queens)
    unusual = b.pawns & (chess.BB_RANK_7 if us else chess.BB_RANK_2)
    if b.ep_square:
        unusual |= chess.BB_PAWN_ATTACKS[not us][b.ep_square] & b.pawns
    for sniper in chess.scan_reversed((xr | xb) & own):
        between = chess.between(k, sniper) & occ
        if between.bit_count() == 1:
            unusual |= between
    unusual &= own
    if unusual:
        yield from b.generate_legal_moves(from_mask=unusual)
    if b.castling_rights & own and not (unusual & b.kings):
        yield from b.generate_castling_moves()

    # Generating a tiny set of moves from attack masks is faster than
    # generating every legal move in every position of the source archive.
    for pieces, landing in (
        (b.queens, orth | diag),
        (b.rooks, orth),
        (b.bishops, diag),
        (b.knights, chess.BB_KNIGHT_ATTACKS[k]),
    ):
        dst = landing & ~own
        if dst:
            for src in chess.scan_reversed(pieces & own & ~unusual):
                for sq in chess.scan_reversed(b.attacks_mask(src) & dst):
                    mv = chess.Move(src, sq)
                    if not b.is_into_check(mv):
                        yield mv
    dst = chess.BB_PAWN_ATTACKS[not us][k] & ~own
    # Normal pawn pushes and captures from a square within two ranks.
    if dst and b.pawns & own:
        for sq in chess.scan_reversed(dst):
            if occ & (1 << sq):
                pawns = chess.BB_PAWN_ATTACKS[not us][sq]
            else:
                direction = 8 if us else -8
                src = sq - direction
                if src < 0 or src > 63:
                    continue
                pawns = 1 << src
                if chess.square_rank(sq) == (3 if us else 4) and not occ & pawns:
                    pawns |= 1 << (src - direction)
            for src in chess.scan_reversed(pawns & b.pawns & own & ~unusual):
                mv = chess.Move(src, sq)
                if b.is_legal(mv):
                    yield mv


def mates(b: chess.Board, first: bool = False):
    result = []
    for mv in possible_checks(b):
        b.push(mv)
        mate = b.is_checkmate()
        b.pop()
        if mate:
            result.append(mv)
            if first:
                break
    return result


def threat_if_idle(b: chess.Board):
    """Analysis probe only. A null move is never a legal answer or a PV."""
    if b.is_check():
        return []
    before = b.ep_square
    b.turn = not b.turn
    b.ep_square = None
    try:
        return mates(b)
    finally:
        b.turn = not b.turn
        b.ep_square = before


def adjudicate(b: chess.Board, *, slow: bool = False):
    """Map each legal defense to all legal mating replies after it."""
    oracle = slow_mates if slow else mates
    out = {}
    for mv in b.legal_moves:
        b.push(mv)
        out[mv] = oracle(b)
        b.pop()
    return out
