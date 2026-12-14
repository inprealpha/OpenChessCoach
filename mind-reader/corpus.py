"""Coverage stress test on complete PGNs. Uses no human intent labels or engine.
Usage: python corpus.py Candidates2024.pgn > coverage.json
Source tested: https://www.pgnmentor.com/events/Candidates2024.pgn
"""

from collections import Counter
import hashlib, json, sys
from pathlib import Path
import chess, chess.pgn
from repair import changed, inventory, signature, takers, notation


def latest_landing(b, sq):
    # No castling-rook substitution: a rook can arrive on d/f during castling.
    for i in range(len(b.move_stack) - 1, -1, -1):
        m = b.move_stack[i]
        if m.to_square == sq:
            return i
        if m.from_square == sq:
            return None
    return None


def escaped(b, kingmove, attacker):
    """Move the non-checking piece elsewhere on its latest turn, then lock all UCIs."""
    i = latest_landing(b, attacker)
    if i is None:
        return {"never_located": 1}, None
    replay = b.copy()
    suffix = []
    while len(replay.move_stack) > i + 1:
        m = replay.pop()
        suffix.insert(0, (m, signature(replay, m)))
    edited = replay.pop()
    if replay.turn == b.turn or replay.piece_type_at(edited.from_square) != b.piece_type_at(
        attacker
    ):
        return {"nonstandard_arrival": 1}, None
    age = len(b.move_stack) - i
    results = {"found_prior_move": 1, "within16": int(age <= 16)}
    original_legal = set(b.legal_moves)
    success = None
    for m in replay.generate_legal_moves(from_mask=chess.BB_SQUARES[edited.from_square]):
        if m == edited:
            continue
        work = replay.copy()
        work.push(m)
        for after, role in suffix:
            if not work.is_legal(after) or signature(work, after) != role or work.is_game_over():
                break
            work.push(after)
        else:
            if not work.is_legal(kingmove) or work.is_game_over():
                continue
            results["any_legal_flip"] = 1
            if (
                work.checkers() != b.checkers()
                or inventory(work) != inventory(b)
                or len(changed(work, b)) != 2
                or all(b.piece_at(chess.parse_square(s)) for s in changed(work, b))
            ):
                continue
            results["same_check_material_one_piece"] = 1
            if (
                set(work.legal_moves) != original_legal | {kingmove}
                or work.castling_rights != b.castling_rights
                or work.ep_square != b.ep_square
            ):
                continue
            results["one_extra_reply"] = 1
            if age <= 16:
                results["one_extra_reply_within16"] = 1
            if age <= 8:
                results["one_extra_reply_within8"] = 1
            if age <= 4:
                results["one_extra_reply_within4"] = 1
            if not success:
                success = (work, age)
    return results, success


def pairs(b):
    """A geometrically plausible but illegal king step. Exclude kings, checkers and captures."""
    king = b.king(b.turn)
    for target in b.attacks(king):
        if b.piece_at(target):
            continue
        m = chess.Move(king, target)
        if not b.is_pseudo_legal(m) or b.is_legal(m):
            continue
        after = b.copy(stack=False)
        after.push(m)
        attackers = after.attackers(after.turn, target)
        if len(attackers) != 1:
            continue
        attacker = next(iter(attackers))
        if attacker in b.checkers() or b.piece_type_at(attacker) == chess.KING:
            continue
        yield m, attacker


def recapture(b):
    """Two captures at different squares. Did the first mover gain a new immediate recapture?"""
    if len(b.move_stack) < 2 or b.is_check():
        return None
    work = b.copy()
    m2 = work.pop()
    shape = signature(work, m2)
    if not work.is_capture(m2):
        return None
    m1 = work.pop()
    if (
        not work.is_capture(m1)
        or m1.to_square == m2.to_square
        or m2.to_square in work.attacks(m1.from_square)
    ):
        return None
    if not any(m.from_square == m1.to_square for m in takers(b, m2.to_square)):
        return None
    result = {"opportunities": 1}
    for repl in takers(work, m1.to_square):
        if repl == m1:
            continue
        result["alternative_taker"] = 1
        new = work.copy()
        new.push(repl)
        if not new.is_legal(m2) or signature(new, m2) != shape or new.is_game_over():
            continue
        new.push(m2)
        if new.is_check() or new.is_game_over() or inventory(new) != inventory(b):
            continue
        result["replayed"] = 1
        if not takers(new, m2.to_square):
            result["capture_unavailable"] = 1
    return result


def run(path, assess=None):
    summary = Counter()
    checks = Counter()
    captures = Counter()
    examples = []
    seen = set()
    with open(path, encoding="utf-8-sig", errors="replace") as stream:
        while (g := chess.pgn.read_game(stream)) is not None:
            assert not g.errors and g.board().fen() == chess.STARTING_FEN
            summary["games"] += 1
            b = g.board()
            for m in g.mainline_moves():
                assert b.is_legal(m)
                summary["plies"] += 1
                b.push(m)
                key = " ".join(b.fen().split()[:4])
                if key in seen:
                    continue
                seen.add(key)
                summary["positions"] += 1
                if rec := recapture(b):
                    captures.update(rec)
                if not b.is_check():
                    continue
                summary["checks"] += 1
                targets = list(pairs(b))
                if targets:
                    summary["positions_with_king_probe"] += 1
                good = False
                for k, a in targets:
                    checks["proposals"] += 1
                    stats, success = escaped(b, k, a)
                    checks.update(stats)
                    if success:
                        good = True
                        if assess:
                            assess(success[0], k, b, success[1])
                        if len(examples) < 2:
                            twin, age = success
                            examples.append(
                                {
                                    "game_no": summary["games"],
                                    "ply": len(b.move_stack),
                                    "attempt": k.uci(),
                                    "attacker": chess.square_name(a),
                                    "age_inclusive": age,
                                    "original": notation(b),
                                    "study": notation(twin),
                                    "legal_before": sorted(x.uci() for x in b.legal_moves),
                                    "legal_after": sorted(x.uci() for x in twin.legal_moves),
                                }
                            )
                summary["positions_with_exact_pair"] += int(good)
    return {
        "sha256": hashlib.sha256(Path(path).read_bytes()).hexdigest(),
        "mainline": summary,
        "king_moves": checks,
        "recaptures": captures,
        "examples": examples,
    }


if __name__ == "__main__":
    print(json.dumps(run(sys.argv[1]), indent=2))
