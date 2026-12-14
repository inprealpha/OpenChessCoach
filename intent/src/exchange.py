"""Separate an immediate legal capture from a sound one on a specified branch."""
from __future__ import annotations

import chess

from plan import MATE, sq


def split(b, target):
    """b is after our follow-up and the opponent is to move."""
    capture, other = [], []
    for q in b.legal_moves:
        if q.to_square == target and b.is_capture(q):
            capture.append(q)
        else:
            other.append(q)
    return capture, other


def piece_record(b, square):
    return {"square": sq(square), "piece": chess.piece_name(b.piece_type_at(square))}


def consequences(b, take):
    """List immediate legal recaptures and captures on a newly opened line."""
    occupied_before = b.occupied
    target = take.to_square
    record = {"capture": b.san(take), "uci": take.uci(),
              "recaptures": [], "other_captures_through_vacated_square": []}
    b.push(take)
    try:
        actor = b.turn
        for move in list(b.generate_legal_captures()):
            src, dst = move.from_square, move.to_square
            answer = {"san": b.san(move), "uci": move.uci()}
            if dst == target:
                b.push(move)
                try:
                    guards = b.attackers(actor, target) & b.pawns
                    attacks = b.attacks(target) & b.occupied_co[not actor]
                    answer["supporting_pawns"] = [sq(p) for p in guards]
                    answer["geometric_attacks"] = [piece_record(b, p) for p in attacks]
                    record["recaptures"].append(answer)
                finally:
                    b.pop()
            elif (b.piece_type_at(src) in (chess.QUEEN, chess.ROOK, chess.BISHOP)
                  and chess.between(src, dst) & occupied_before == chess.BB_SQUARES[take.from_square]):
                answer["victim"] = piece_record(b, dst)
                answer["vacated_square"] = sq(take.from_square)
                record["other_captures_through_vacated_square"].append(answer)
    finally:
        b.pop()
    return record


def estimate(b, target, engine, nodes):
    """Score the opponent's best target capture and its best alternative."""
    groups = split(b, target)
    result = {}
    for name, moves in zip(("capture", "other"), groups):
        if not moves:
            result[name] = None
            continue
        score, pv, depth = engine.search(b, nodes, moves=moves, pvlen=6)[0]
        line = [chess.Move.from_uci(u) for u in pv.split()]
        row = {"uci": pv, "line": b.variation_san(line), "depth": depth}
        if abs(score) < MATE // 2:
            row["actor_cp"] = -score
        else:
            row["mate_for"] = "opponent" if score > 0 else "actor"
        result[name] = row
    if all(row and "actor_cp" in row for row in result.values()):
        result["cost_to_opponent_of_taking_cp"] = max(
            0, result["capture"]["actor_cp"] - result["other"]["actor_cp"])
    return result


def compare(b, defense, proposals, target, engine=None, nodes=8192):
    """b is just after the player's initial move. The defense is in UCI.

    Resolve the supplied moves from the same post-defense position. A move
    that gives up the piece or ends the game receives no deterrence score.
    """
    actor = not b.turn
    original = b.piece_at(target)
    if original is None or original.color != actor or original.piece_type in (chess.PAWN,chess.KING):
        raise ValueError("A nonking, nonpawn piece must occupy the target")
    answer = {}
    b.push_uci(defense)
    try:
        if b.piece_at(target) != original:
            raise ValueError("The named defense already takes the occupant")
        if b.is_game_over():
            raise ValueError("The named defense ends the game")
        for san in proposals:
            step = b.parse_san(san)
            if not step or step not in b.legal_moves:
                raise ValueError("A tested continuation must be legal")
            info = {"uci": step.uci()}
            answer[b.san(step)] = info
            b.push(step)
            try:
                if step.from_square == target or b.piece_at(target) != original:
                    info["occupant_left"] = True
                    continue
                if b.is_game_over():
                    info["terminal"] = True
                    continue
                info["supporting_pawns"] = [sq(p) for p in b.attackers(actor,target) & b.pawns]
                info["captures"] = [consequences(b, q) for q in split(b,target)[0]]
                if engine:
                    info["estimates"] = estimate(b,target,engine,nodes)
            finally:
                b.pop()
    finally:
        b.pop()
    return answer
