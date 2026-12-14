"""Local post-game generator. Input is one already graded game. Output is a small drill bank."""
from __future__ import annotations
import argparse
from functools import lru_cache
import json
import os
from pathlib import Path
import chess
import chess.engine

VALUE = (0, 1, 3, 3, 5, 9, 100)
MOVE = chess.Move.from_uci


def cp(score):
    if "cp" in score:
        return score["cp"]
    return 10000 if score["mate"] > 0 else -10000


def after(board, move):
    child = board.copy(stack=False)
    child.push_uci(move)
    return child


def san(board, move):
    return board.san(MOVE(move))


def net_before_recapture(board, plan, reply):
    """Short tangible effect from the player's perspective, counted from before the plan."""
    running = 0
    child = board.copy(stack=False)
    for sign, uci in ((-1, plan), (1, reply)):
        move = MOVE(uci)
        victim = chess.PAWN if child.is_en_passant(move) else child.piece_type_at(move.to_square)
        running += sign * (VALUE[victim or 0] + (VALUE[move.promotion] - 1 if move.promotion else 0))
        child.push(move)
    target = MOVE(reply).to_square
    if any(child.generate_legal_captures(to_mask=chess.BB_SQUARES[target])):
        running -= VALUE[child.piece_type_at(target)]
    return running


def mates_now(board):
    return any(board.gives_check(m) and after(board, m.uci()).is_checkmate() for m in board.legal_moves)


def on_square(board, q):
    return board.generate_legal_captures(to_mask=chess.BB_SQUARES[q])


def witness(stop, keep, plan, reply):
    """The same proposed move fails in stop and lacks that immediate danger in keep."""
    bad, good = after(stop, plan), after(keep, plan)
    if after(bad, reply).is_checkmate():
        return not mates_now(good)
    q = MOVE(reply).to_square
    if (bad.piece_type_at(q) or 0) < chess.KNIGHT or bad.piece_at(q) != good.piece_at(q):
        return False
    return net_before_recapture(stop, plan, reply) >= 2 and all(
        net_before_recapture(keep, plan, r.uci()) <= 0 for r in on_square(good, q)
    )


def candidate_pairs(game):
    moves = game["moves"]
    for prev, row in zip(moves, moves[1:]):
        if row["ply"] < 9 or row["side"] != game["side"]:
            continue
        actual = chess.Board(row["fenBefore"])
        if actual.is_check():
            continue
        best = cp(row["candidates"][0]["score"])
        played = cp(row["playedScore"])
        if not -200 <= best <= 500:
            continue
        mistake = best - played >= 130 and played <= 180
        if not mistake and not (best - played <= 110 and played >= -180):
            continue
        p, plan = chess.Board(prev["fenBefore"]), row["uci"]
        if after(p, prev["uci"]).fen().split()[:4] != actual.fen().split()[:4]:
            raise ValueError("The provided grade rows are not consecutive positions.")
        root = cp(prev["candidates"][0]["score"])
        for rank, candidate in enumerate(prev["candidates"][:5]):
            other, value = candidate["uci"], cp(candidate["score"])
            if other == prev["uci"] or root - value > 100 or not -500 <= value <= 200:
                continue
            alt = after(p, other)
            m = MOVE(plan)
            if alt.is_check() or m not in alt.legal_moves:
                continue
            if actual.piece_type_at(m.to_square) != alt.piece_type_at(m.to_square):
                continue
            if actual.is_en_passant(m) != alt.is_en_passant(m) or actual.gives_check(m) != alt.gives_check(m):
                continue
            stop, keep = (actual, alt) if mistake else (alt, actual)
            d = after(stop, plan)
            if not any(witness(stop, keep, plan, r.uci()) for r in d.legal_moves
                       if d.is_capture(r) or d.gives_check(r)):
                continue
            yield dict(parent=p, stop=stop, keep=keep, plan=plan, actual=prev["uci"],
                       other=other, mistake=mistake, rank=rank, ply=row["ply"])


def make_query(engine):
    @lru_cache(maxsize=1000)
    def search(fen, nodes, force=None):
        b = chess.Board(fen)
        if b.is_game_over():
            return (-10000 if b.is_checkmate() else 0), None
        engine.configure({"Clear Hash": None})
        kwargs = {"root_moves": [MOVE(force)]} if force else {}
        info = engine.analyse(b, chess.engine.Limit(nodes=nodes), **kwargs)
        return info["score"].pov(b.turn).score(mate_score=10000), info["pv"][0].uci()
    return lambda board, nodes, force=None: search(board.fen(), nodes, force)


def examine(x, ask, nodes):
    a, b, u = x["stop"], x["keep"], x["plan"]
    penalty, r = ask(after(a, u), nodes)
    if not r or not witness(a, b, u, r):
        return None
    if nodes == 6000 and penalty < -140:
        return None
    fix, v = ask(a, nodes)
    if nodes == 6000 and (fix < -180 or penalty + fix < 160):
        return None
    good = -ask(after(b, u), nodes)[0]
    best = ask(b, nodes)[0]
    return dict(penalty=penalty, reply=r, fix=fix, repair=v, good=good,
                bad_gap=fix+penalty, good_gap=best-good, best=best)


def rank(x):
    e = x["screen"]
    strong = e["bad_gap"] >= 230 and e["good_gap"] <= 40 and e["penalty"] >= 100
    balanced = min(e["fix"], e["good"]) >= -100 and max(e["fix"], e["best"]) <= 250
    return (not x["mistake"], not strong, not balanced, x["rank"],
            max(0, e["good_gap"]), x["ply"], x["other"])


def verify(x, ask):
    a, b, u = x["stop"], x["keep"], x["plan"]
    e = examine(x, ask, 50000)
    if not e or e["reply"] != x["screen"]["reply"] or san(a, u) != san(b, u):
        return None
    if e["fix"] < -180 or e["bad_gap"] < 170 or e["penalty"] < -90:
        return None
    if e["good"] < -170 or e["good_gap"] > 90:
        return None
    p = x["parent"]
    best = ask(p, 50000)[0]
    # A real move can be a blunder too. Require both opponent options to be plausible.
    if best + max(e["fix"], e["best"]) > 135:
        return None
    if any(best - ask(p, 50000, choice)[0] > 135 for choice in (x["actual"], x["other"])):
        return None
    v, r = e["repair"], e["reply"]
    if v == u:
        return None
    d, q = after(a, v), MOVE(r).to_square
    if after(after(a, u), r).is_checkmate():
        if mates_now(d):
            return None
    elif d.color_at(q) == a.turn and any(net_before_recapture(a, v, m.uci()) >= 2 for m in on_square(d, q)):
        return None
    return dict(**e, parent_cp=best)


def crossover(x, e, ask):
    """Optional premium check. Both wrong moves must have visible tactical replies."""
    a, b, u, v = x["stop"], x["keep"], x["plan"], e["repair"]
    if MOVE(v) not in b.legal_moves or san(a, v) != san(b, v):
        return None
    if a.piece_type_at(MOVE(v).to_square) != b.piece_type_at(MOVE(v).to_square):
        return None
    other = ask(after(b, v), 50000)[0]
    if other < -160 or other + e["good"] < 170:
        return None
    n = 150000
    p = x["parent"]
    best = ask(p, n)[0]
    if best + max(ask(a, n)[0], ask(b, n)[0]) > 135:
        return None
    if any(best - ask(p, n, choice)[0] > 135 for choice in (x["actual"], x["other"])):
        return None
    lines = []
    for board, sibling, right, wrong, cap in ((a, b, v, u, 90), (b, a, u, v, 160)):
        good = -ask(after(board, right), n)[0]
        penalty, r = ask(after(board, wrong), n)
        if good < -170 or ask(board, n)[0] - good > 90 or penalty < -cap or good + penalty < 170:
            return None
        if not r or not witness(board, sibling, wrong, r):
            return None
        lines.append((penalty, r))
    return lines


def describe(board, plan, reply):
    d = after(board, plan)
    m = MOVE(reply)
    if after(d, reply).is_checkmate():
        return f"{san(d, reply)} is checkmate."
    role = chess.piece_name(d.piece_type_at(m.from_square))
    target = chess.piece_name(d.piece_type_at(m.to_square))
    return f"The {role} on {chess.square_name(m.from_square)} can take the {target} on {chess.square_name(m.to_square)}."


def generate(game, ask, premium=False):
    candidates = []
    for x in candidate_pairs(game):
        e = examine(x, ask, 6000)
        if e and e["penalty"] >= -140 and e["fix"] >= -180 and e["bad_gap"] >= 160 and e["good"] >= -170 and e["good_gap"] <= 80:
            candidates.append(dict(**x, screen=e))
    if not candidates:
        return {}
    x = min(candidates, key=rank)
    e = verify(x, ask)
    if not e:
        return {}
    p, a, b, u, v = x["parent"], x["stop"], x["keep"], x["plan"], e["repair"]
    stop, keep = (x["actual"], x["other"]) if x["mistake"] else (x["other"], x["actual"])
    lines = crossover(x, e, ask) if premium else None
    penalty, r = lines[0] if lines else (e["penalty"], e["reply"])
    z = dict(fen=p.fen(), stop=san(p, stop), keep=san(p, keep), plan=san(a, u),
             punish=san(after(a, u), r), repair=san(a, v), real="stop" if x["mistake"] else "keep",
             punish_cp=penalty, repair_cp=e["fix"], parent_cp=e["parent_cp"],
             reason=describe(a, u, r), cue="What did their last move start or stop attacking?")
    if lines:
        second, reply = lines[1]
        z.update(contrast=san(b, v), response=san(after(b, v), reply), response_cp=second, dualproof=True)
        z["reason"] += " " + describe(b, v, reply)
    following = next((m for m in game["moves"] if m["ply"] == x["ply"] + 1), None)
    if following:
        source = after(a if x["mistake"] else b, u)
        if following["uci"] and MOVE(following["uci"]) in source.legal_moves:
            z["game_reply"] = san(source, following["uci"])
    return {"game": z}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("game", type=Path)
    ap.add_argument("--engine", default=os.getenv("STOCKFISH", "stockfish"))
    ap.add_argument("--premium", action="store_true")
    args = ap.parse_args()
    with chess.engine.SimpleEngine.popen_uci(args.engine) as engine:
        engine.configure({"Threads": 1, "Hash": 16})
        print(json.dumps(generate(json.loads(args.game.read_text()), make_query(engine), args.premium), indent=2))
