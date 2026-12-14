"""Optional deterministic source of synthetic legal games for the replay experiment.

Offline proposal search, optimized for the chess relation in recipe.json. The
separate verifier replays every move and computes the accepted relation itself.
No claim of plausibility under a rating-conditioned player is made.
"""
from collections import Counter
from pathlib import Path
import argparse
import json
import random
import chess
from frame_tools import verify, VALUE, name

SEED = 843682
N = {False: 60, True: 40}  # per class, diagonal for initial work, orthogonal for transfer


def lines(board, live, need, rng):
    side = board.turn
    if board.is_check():
        return
    for kind in (chess.BISHOP, chess.ROOK, chess.QUEEN):
        for source in board.pieces(kind, side):
            for victim in board.attacks(source):
                if board.color_at(victim) != (not side):
                    continue
                if board.piece_type_at(victim) not in ((4, 5) if live else (1,)):
                    continue
                axis = (name(source)[0] == name(victim)[0] or name(source)[1] == name(victim)[1])
                ray = chess.between(source, victim)
                if not ray or axis not in need:
                    continue
                for knight in board.pieces(chess.KNIGHT, side):
                    for blocked in chess.scan_forward(ray & board.attacks_mask(knight)):
                        off = board.attacks_mask(knight) & ~ray & ~board.occupied
                        for open_sq in chess.scan_forward(off):
                            routes = paired_routes(board, knight, blocked, open_sq, ray, victim, live, rng)
                            for path1, path2, final in routes:
                                yield source, victim, path1, path2, final, axis


def paired_routes(board, start, h, v, ray, victim, live, rng):
    """Two quiet knight routes around an identical intervening legal choice."""
    side = board.turn
    ends = (chess.BB_KNIGHT_ATTACKS[h] & chess.BB_KNIGHT_ATTACKS[v]
            & ~ray & ~board.occupied & ~chess.BB_KNIGHT_ATTACKS[victim])
    h0, v0 = chess.Move(start, h), chess.Move(start, v)
    if (not ends or not board.is_legal(h0) or not board.is_legal(v0) or
            board.gives_check(h0) or board.gives_check(v0)):
        return
    a, b = board.copy(stack=False), board.copy(stack=False)
    a.push(h0)
    b.push(v0)
    if live and a.is_attacked_by(side, victim):
        return
    common = [m for m in a.legal_moves
              if not a.is_capture(m) and not a.gives_check(m) and m.from_square != victim
              and b.is_legal(m) and not b.gives_check(m) and not (1 << m.to_square) & ray]
    rng.shuffle(common)
    for dst in chess.scan_forward(ends):
        for wait in common[:4]:
            u, w = a.copy(stack=False), b.copy(stack=False)
            u.push(wait)
            w.push(wait)
            h1, v1 = chess.Move(h, dst), chess.Move(v, dst)
            if not u.is_legal(h1) or not w.is_legal(v1) or u.is_capture(h1) or u.gives_check(h1):
                continue
            if live and u.is_attacked_by(side, victim):
                continue
            u.push(h1)
            w.push(v1)
            if u.fen() == w.fen():
                yield [h0, wait, h1], [v0, wait, v1], u


def offer(board, source, victim, live):
    """Propose one quiet major-piece move and one pawn capture with bounded scores."""
    quiet, grab = [], []
    for move in board.legal_moves:
        gain = VALUE[board.piece_type_at(move.to_square) or 0]
        if move.promotion or board.is_castling(move) or board.is_en_passant(move) or gain > 1:
            continue
        if not gain and board.piece_type_at(move.from_square) not in (4, 5):
            continue
        if live and ((not gain) != (move.from_square == victim)):
            continue
        if not live and not gain and board.is_attacked_by(not board.turn, move.from_square):
            continue
        if board.gives_check(move):
            continue
        t = board.copy(stack=False)
        t.push(move)
        losses = [(VALUE[t.piece_type_at(c.to_square) or 0], c) for c in t.generate_legal_captures()]
        cost = max([0] + [x for x, _ in losses])
        if not gain:
            if cost <= 1:
                quiet.append((move, -cost))
        elif live:
            punish = chess.Move(source, victim)
            if (cost, punish) in losses and cost >= 5:
                t.push(punish)
                if not any(c.to_square == victim for c in t.generate_legal_captures()):
                    grab.append((move, gain - cost))
        elif cost <= 1:
            grab.append((move, gain - cost))
    for q, y in quiet:
        for t, x in grab:
            if q.from_square != t.from_square and ((live and x < y) or (not live and x > y)):
                return q, t


def uci(moves):
    return " ".join(m.uci() for m in moves)


def search(matched=True):
    rng = random.Random(SEED)
    counts, bins = Counter(), Counter()
    results, seen = [], set()
    for game in range(10000):
        board = chess.Board()
        done = False
        for ply in range(56):
            if board.is_game_over():
                break
            for live in (True, False):
                need = [a for a in (True, False) if counts[live, a] < N[a]]
                if not need:
                    continue
                for x, y, first, second, final, axis in lines(board, live, need, rng):
                    key = final.board_fen()
                    if key in seen:
                        continue
                    pair = offer(final, x, y, live)
                    if not pair:
                        continue
                    # Match coarse presentation-only cues across labels. Otherwise
                    # "retreat iff it is a queen" achieved 67.5% on the first test bank.
                    queen = final.piece_type_at(pair[0].from_square) == chess.QUEEN
                    pawn = final.piece_type_at(pair[1].from_square) == chess.PAWN
                    bucket = (axis, live, queen, pawn, final.turn)
                    quota = N[axis] // 8 + int(not axis and (queen ^ pawn ^ final.turn))
                    if matched and bins[bucket] >= quota:
                        continue
                    row = [uci(board.move_stack), uci(first), uci(second), *(m.uci() for m in pair)]
                    try:
                        e = verify(row)
                    except ValueError:
                        continue
                    if (e.live, e.axis) != (live, axis):
                        continue
                    counts[live, axis] += 1
                    bins[bucket] += 1
                    results.append(row)
                    seen.add(key)
                    if len(results) == 2 * sum(N.values()):
                        print("Verified", len(results), "endpoints from", game + 1, "playouts")
                        return results
                    done = True
                    break
                if done:
                    break
            if done:
                break
            board.push(rng.choice(list(board.legal_moves)))
    raise RuntimeError(f"Insufficient examples {counts}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit-original", action="store_true",
                        help="reproduce the original shortcut without writing a deck")
    args = parser.parse_args()
    rows = search(matched=not args.audit_original)
    checks = [verify(row) for row in rows]
    test = [e for e in checks if e.axis]
    count = sum((e.clips[0].after.piece_type_at(e.quiet.from_square) == chess.QUEEN) == e.live
                for e in test)
    print(f"Retreat only for a queen, transfer bank {count}/{len(test)}")
    if not args.audit_original:
        path = Path(__file__).resolve().with_name("deck.json")
        path.write_text("[\n" + ",\n".join(json.dumps(row) for row in rows) + "\n]\n")
