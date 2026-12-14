"""Small, offline interpreter for two-frame chess experiments.

The JSON is a specimen of an agent's proposed interaction. No language model is
called. No script, natural-language instruction, path or URL is executable in it.
"""
from collections import Counter
from dataclasses import dataclass
from itertools import product
from pathlib import Path
import json
import random
import chess

HERE = Path(__file__).resolve().parent
VALUE = (0, 1, 3, 3, 5, 9, 0)
name = chess.square_name


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def compile_recipe(raw):
    """Small typed vocabulary. Cap input, board variable count and step count."""
    require(len(raw.encode("utf-8")) <= 2048, "program too large")
    obj = json.loads(raw)
    require(type(obj) is dict and set(obj) == {"variables", "conditions", "interaction"}, "keys")
    var = obj["variables"]
    require(type(var) is dict and set(var) == {"x", "y"}, "two piece variables")
    for arg in var.values():
        require(type(arg) is list and len(arg) == 2 and arg[0] in ("us", "them"), "side")
        require(type(arg[1]) is str and 1 <= len(arg[1]) <= 6 and
                set(arg[1]) <= set("PNBRQK"), "piece domain")
    tests = obj["conditions"]
    sq = ("from", "to", "x", "y")
    require(type(tests) is list and 1 <= len(tests) <= 12, "test count")
    for c in tests:
        require(type(c) is list and (
            (len(c) == 2 and c[0] == "unchanged" and c[1] in sq) or
            (len(c) == 4 and c[0] in ("attacks", "misses") and
             c[1] in ("before", "after") and c[2] in sq and c[3] in sq)), "bad test")
    allowed = ([["show", frame] for frame in ("before", "after", "replay")]
               + [["choose", a, "or_pass"] for a in sq]
               + [["trace", a, b] for a in sq for b in sq if a != b]
               + [["choose", "move", "material"]])
    steps = obj["interaction"]
    require(type(steps) is list and 1 <= len(steps) <= 7 and all(s in allowed for s in steps),
            "unknown interaction")
    require(steps[-1] == ["choose", "move", "material"], "need a move as the final step")
    return obj


RECIPE = compile_recipe((HERE / "recipe.json").read_text())


@dataclass
class Clip:
    before: chess.Board
    last: chess.Move
    after: chess.Board


def answers(c, spec=RECIPE):
    """Relational query over two positions. 'Us' denotes the next player."""
    after, before = c.after, c.before

    def domain(var):
        side, kinds = spec["variables"][var]
        color = after.turn if side == "us" else not after.turn
        return [s for s, p in after.piece_map().items()
                if p.color == color and p.symbol().upper() in kinds]

    def holds(test, bind):
        op = test[0]
        if op == "unchanged":
            s = bind[test[1]]
            return after.piece_at(s) == before.piece_at(s)
        _, when, x, y = test
        board = before if when == "before" else after
        attacked = bind[y] in board.attacks(bind[x])
        return attacked == (op == "attacks")

    result = []
    for x, y in product(domain("x"), domain("y")):
        bind = {"from": c.last.from_square, "to": c.last.to_square, "x": x, "y": y}
        if x != y and all(holds(test, bind) for test in spec["conditions"]):
            result.append((x, y))
    return result


def replay(prefix, suffix):
    b = chess.Board()
    for mv in prefix.split() + suffix.split():
        require(not b.is_game_over(), "play past game end")
        b.push_uci(mv)
    require(not b.is_game_over(claim_draw=True), "terminal endpoint")
    end = b.copy()
    m = b.pop()
    require(not b.is_capture(m) and not m.promotion and
            b.piece_type_at(m.from_square) == chess.KNIGHT, "expected a quiet knight move")
    return Clip(b, m, end)


def gain(board, move):
    n = chess.PAWN if board.is_en_passant(move) else board.piece_type_at(move.to_square)
    return VALUE[n or 0] + (VALUE[move.promotion] - 1 if move.promotion else 0)


def grade(board, move):
    """The announced game is just net material through the opponent's reply."""
    require(move in board.legal_moves and not board.gives_check(move), "invalid offered move")
    post = board.copy(stack=False)
    post.push(move)
    require(not post.is_game_over(), "move ends game")
    replies = []
    for reply in post.legal_moves:
        if post.gives_check(reply):
            post.push(reply)
            mate = post.is_checkmate()
            post.pop()
            require(not mate, "mate in a material exercise")
        replies.append((gain(post, reply), reply))
    cost = max(a for a, b in replies)
    return gain(board, move) - cost, [b for a, b in replies if a == cost]


@dataclass
class Exercise:
    clips: tuple
    witness: tuple
    live: bool
    axis: bool
    quiet: chess.Move
    grab: chess.Move
    scores: tuple

    @property
    def correct(self):
        return self.quiet if self.scores[0] > self.scores[1] else self.grab


def verify(row):
    """Check the candidate even if the proposer labeled it incorrectly."""
    prefix, line1, line2, q, g = row
    h, v = replay(prefix, line1), replay(prefix, line2)
    a, b = line1.split(), line2.split()
    require(len(a) == len(b) == 3 and a[1] == b[1] and a[0][:2] == b[0][:2]
            and a[0][2:] == a[2][:2] and b[0][2:] == b[2][:2], "not a matched path")
    f = h.after
    require(f.fen() == v.after.fen() and h.last.from_square != v.last.from_square
            and h.last.to_square == v.last.to_square and not f.is_check(), "endpoints differ")
    require(not h.before.is_check() and not v.before.is_check(), "check in prior frame")
    require(not answers(v), "multiple successful routes")
    binding = answers(h)
    live = bool(binding)
    if not live:
        # Foils can open a real line to a pawn. Neither opens one to a major piece.
        pawn = {**RECIPE, "variables": {**RECIPE["variables"], "y": ["us", "P"]}}
        binding = answers(h, pawn)
        require(not answers(v, pawn), "foil lacks a matched control")
    require(len(binding) == 1, "ambiguous or no line")
    x, y = binding[0]
    require(chess.between(x, y) & (1 << h.last.from_square), "unverified geometry")
    axis = name(x)[0] == name(y)[0] or name(x)[1] == name(y)[1]
    quiet, grab = map(chess.Move.from_uci, (q, g))
    require(f.piece_type_at(quiet.from_square) in (chess.ROOK, chess.QUEEN) and
            not f.is_capture(quiet) and gain(f, grab) == 1 and
            quiet.from_square != grab.from_square, "offer types")
    u, _ = grade(f, quiet)
    t, replies = grade(f, grab)
    require(u >= -1 and (u > t if live else t > u), "wrong or tied bounded score")
    if live:
        punish = chess.Move(x, y)
        require(quiet.from_square == y and t <= -4 and replies == [punish], "different refutation")
        z = f.copy(stack=False)
        z.push(grab)
        z.push(punish)
        require(not any(m.to_square == y for m in z.generate_legal_captures()), "recapture")
    return Exercise((h, v), (x, y), live, axis, quiet, grab, (u, t))


def run_steps(exercise, response, seed, spec=RECIPE):
    """Simulate a controller. Only the shuffled choices and board are for display."""
    rng = random.Random(seed)
    routes = list(exercise.clips)
    rng.shuffle(routes)
    choices = [exercise.quiet, exercise.grab]
    rng.shuffle(choices)
    bindings = [{"from": name(c.last.from_square), "to": name(c.last.to_square),
                 "x": name(x), "y": name(y)}
                for c in routes for x, y in answers(c, spec)]
    gradebook = []
    for step in spec["interaction"]:
        op, arg, *etc = step
        if op == "show":
            gradebook.append(("show", arg))
        elif op == "choose" and arg != "move":
            valid = {row[arg] for row in bindings} or {"pass"}
            options = ([name(c.last.from_square) for c in routes] + ["pass"]
                       if arg == "from" else "any square or pass")
            gradebook.append((arg, options, response.get(arg) in valid))
        elif op == "trace" and bindings:
            accept = {row[arg] + row[etc[0]] for row in bindings}
            gradebook.append(("trace", response.get("trace") in accept))
        elif op == "choose" and arg == "move":
            board = routes[0].after
            gradebook.append(("move", [board.san(m) for m in choices],
                              response.get("move") == exercise.correct.uci()))
    return gradebook


# 1.b4 g6 2.e3 Bg7 3.a4 e6 4.h3 a5 5.d3 Nf6/Ne7 6.g3 Nd5
EXAMPLE = ["b2b4 g7g6 e2e3 f8g7 a2a4 e7e6 h2h3 a7a5 d2d3",
           "g8f6 g2g3 f6d5", "g8e7 g2g3 e7d5", "a1a2", "b4a5"]


def deck():
    rows = json.loads((HERE / "deck.json").read_text())
    verified = [verify(row) for row in rows]
    require(len({e.clips[0].after.fen().split()[0] for e in verified}) == len(rows),
            "duplicate endpoint")
    # An agent can overfit a course to accidental UI correlations. In each pool,
    # classifiers based only on these three joint features must be at chance.
    for axis in (False, True):
        counts = {True: Counter(), False: Counter()}
        for e in verified:
            if axis != e.axis:
                continue
            board = e.clips[0].after
            key = (board.turn, board.piece_type_at(e.quiet.from_square),
                   board.piece_type_at(e.grab.from_square) == chess.PAWN)
            counts[e.live][key] += 1
        require(counts[True] == counts[False] and len(counts[True]) == 8,
                "nuisance feature leakage")
    return verified


def self_check():
    # A red-team pass: invalid programs and mismatched boards must fail closed.
    bad_programs = [
        {**RECIPE, "url": "forbidden"},
        {**RECIPE, "interaction": [["send", "history"]]},
        {**RECIPE, "conditions": [["eval", "x"]]},
        {**RECIPE, "conditions": RECIPE["conditions"] * 8},
    ]
    for bad in bad_programs:
        try:
            compile_recipe(json.dumps(bad))
        except ValueError:
            continue
        raise AssertionError("accepted invalid program")
    for edit in ("g8e7 g2g3 e7g8", "g8e7 g2g3 e7d4"):
        try:
            verify(EXAMPLE[:2] + [edit] + EXAMPLE[3:])
        except ValueError:
            continue
        raise AssertionError("accepted invalid route")
    e = verify(EXAMPLE)
    require(e.scores == (-1, -4), "example changed")
    ok = run_steps(e, {"from": "f6", "trace": "g7a1", "move": "a1a2"}, 1)
    bad = run_steps(e, {"from": "e7", "trace": "d5a1", "move": "b4a5"}, 1)
    require([r[-1] for r in ok if r[0] != "show"] == [True] * 3, "good transcript")
    require([r[-1] for r in bad if r[0] != "show"] == [False] * 3, "bad transcript")
    # Same primitives, new question: identify the victim and point back to the
    # vacated square. No new UI handler or learnable parameter is needed.
    other = compile_recipe(json.dumps({**RECIPE, "interaction": [
        ["show", "after"], ["choose", "y", "or_pass"], ["trace", "y", "from"],
        ["choose", "move", "material"]]}))
    alt = run_steps(e, {"y": "a1", "trace": "a1f6", "move": "a1a2"}, 2, other)
    require([r[-1] for r in alt if r[0] != "show"] == [True] * 3, "alternate recipe")
    return e, ok, bad


if __name__ == "__main__":
    e, ok, bad = self_check()
    print("Both routes reach", e.clips[0].after.fen())
    print("Scores for Ra2 and bxa5", e.scores)
    print("Correct transcript", ok)
    print("Counterexample", bad)
    d = deck()
    print("Verified paired boards", len(d))
    for axis in (False, True):
        print("File/rank" if axis else "Diagonal",
              {label: sum(e.live == live and e.axis == axis for e in d)
               for label, live in (("danger", True), ("foil", False))})
    print("Three presentation cues jointly balanced in both pools")
    print("Always protect a major piece, danger-only", "100%")
    print("Always protect a major piece, revised", f"{sum(e.live for e in d)/len(d):.0%}")
