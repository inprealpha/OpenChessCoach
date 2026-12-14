"""Offline stress tests of the two exercise designs. Python 3.10+ and chess 1.11.2."""
from fractions import Fraction
import json
from pathlib import Path
import sys

import chess

ROOT = Path(__file__).resolve().parent.parent
VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3,
         chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}


def points(board, square):
    return VALUE[board.piece_type_at(square)]


def rescue(board, uci):
    """Accept a move if it moves an attacked piece or takes the last mover.

    If rejecting, answer with the last mover's biggest available target.
    The target is chosen before looking at the proposed move.
    """
    last = board.peek().to_square
    attacks = board.attacks(last)
    targets = [chess.Move(last, dst) for dst in attacks
               if board.color_at(dst) == board.turn]
    targets.sort(key=lambda move: (-points(board, move.to_square), move.uci()))
    move = chess.Move.from_uci(uci)
    keep = move.from_square in attacks or move.to_square == last
    return keep, targets[0].uci() if targets and not keep else None


def static(board, uci):
    """Use the old attack map of one piece, with approximate material credit.

    No lookahead, engine, subsequent position, alternative, score or label.
    Pinned pieces still attack geometrically. This deliberately ignores
    blockers that move, other attackers, the proposal's gains and check.
    """
    last = board.peek().to_square
    move = chess.Move.from_uci(uci)
    src, dst = move.from_square, move.to_square
    if dst == last:
        return True, None
    possible = []
    for sq in board.attacks(last):
        if sq == src or (sq != dst and board.color_at(sq) != board.turn):
            continue
        victim = points(board, src if sq == dst else sq)
        defenders = set(board.attackers(board.turn, sq)) - {src}
        net = victim - (points(board, last) if defenders else 0)
        if net >= 2:
            possible.append((-net, chess.Move(last, sq).uci()))
    return (False, min(possible)[1]) if possible else (True, None)


def captures(board, move):
    victim = 1 if board.is_en_passant(move) else (
        points(board, move.to_square) if board.is_capture(move) else 0)
    return victim + (VALUE[move.promotion] - 1 if move.promotion else 0)


def after_move(board, uci):
    """Recreate the post-move alarm. Retain all ties for the largest gain."""
    b = board.copy()
    proposal = b.parse_uci(uci)
    credit = captures(b, proposal)
    b.push(proposal)
    wins = {}
    for m in b.legal_moves:
        gain = captures(b, m) - credit
        target = b.piece_type_at(m.to_square)
        b.push(m)
        if b.is_checkmate():
            wins[m.uci()] = 100
        elif target in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN):
            recapture = max((captures(b, v) for v in b.legal_moves
                             if v.to_square == m.to_square and b.is_capture(v)), default=0)
            if gain - recapture >= 2:
                wins[m.uci()] = gain - recapture
        b.pop()
    return {u for u, v in wins.items() if v == max(wins.values())}


def decision(row, rule):
    _, setup, x, reply, y = row["line"].split()
    board = chess.Board(row["fen"])
    board.push_uci(setup)
    # Each rule sees one proposal at a time. No joint ranking or feedback.
    take_x, answer = rule(board, x)
    take_y, _ = rule(board, y)
    # Verify that every archived reference reply we use is a legal continuation.
    assert board.is_valid()
    board.parse_uci(y)
    board.push_uci(x)
    board.push_uci(reply)
    assert board.is_valid()
    exact = not take_x and answer == reply
    return (not take_x, take_y, exact, exact and take_y, take_x == take_y)


def audit_cards():
    rows = [json.loads(s) for s in (ROOT / "transfer/cases.jsonl").read_text().splitlines()]
    assert len(rows) == len({r["n"] for r in rows}) == 144
    assert sum(r["actualMistake"] for r in rows) == 13
    counts = {}
    matched = []
    print("N, reject costly, keep sound, reject with exact reply, both with reply, same verdict")
    for rule in [rescue, static]:
        results = [(r, decision(r, rule)) for r in rows]
        if rule is static:
            matched = [r for r, pair in results if pair[-1]]
        for group, select in [("all", lambda n: True),
                              ("first", lambda n: n <= 96),
                              ("next", lambda n: n > 96)]:
            pairs = [v for r, v in results if select(r["n"])]
            totals = (len(pairs), *map(sum, zip(*pairs)))
            counts[rule.__name__, group] = totals
            print(rule.__name__, group, totals)
    assert counts["rescue", "all"] == (144, 135, 93, 91, 83, 52)
    assert counts["static", "all"] == (144, 127, 134, 124, 115, 25)
    assert counts["static", "first"] == (49, 43, 45, 42, 39, 8)
    assert counts["static", "next"] == (95, 84, 89, 82, 76, 17)
    # Descriptive controls chosen after seeing the exercise design.
    solved = 0
    for row in rows:
        _, setup, x, stored, y = row["line"].split()
        board = chess.Board(row["fen"])
        board.push_uci(setup)
        costly, sound = after_move(board, x), after_move(board, y)
        for found, archived in [(costly, row["alarms"][2]), (sound, row["alarms"][4])]:
            assert (archived in found) if found else (archived is None)
        if row in matched:
            solved += int(row["alarms"][2] == stored and not sound)
    assert solved == 24 and len(matched) == 25
    print("Post-move alarms, both right with stored reply where static gives the same verdict",
          solved, "of", len(matched))


def audit_mates():
    # These are only the published illustrative positions, never test-bank material.
    sys.path.insert(0, str(ROOT / "delayed"))
    from probe import YES, NO
    chance = Fraction(1)
    for item in [YES, NO]:
        board = item.board()
        def survives(move):
            trial = board.copy()
            trial.push(move)
            for reply in trial.legal_moves:
                trial.push(reply)
                mate = trial.is_checkmate()
                trial.pop()
                if mate:
                    return False
            return True

        legal = list(board.legal_moves)
        good = [m for m in legal if survives(m)]
        captures = [m for m in legal if board.is_capture(m)]
        assert not any(board.is_en_passant(m) for m in captures)
        best = max(points(board, m.to_square) for m in captures)
        greedy = [m for m in captures if points(board, m.to_square) == best]
        assert all(m in good for m in greedy)
        chance *= Fraction(len(good), len(legal))
        print("Mate probe", item.source, len(good), "of", len(legal),
              "pass. Highest-value captures", [board.san(m) for m in greedy])
    assert chance == Fraction(50, 111)
    print("Uniform independent pair success", chance, f"({float(chance):.2%})")


if __name__ == "__main__":
    audit_cards()
    audit_mates()
