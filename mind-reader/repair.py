"""Reconstruct a proposed line, find the first failed move and test a nearby history.
Offline. Requires pip install chess==1.11.2. Run python repair.py --help.
"""

import argparse
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
import json, re
import chess
import chess.engine
import chess.pgn

BLACK = "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1"
WHITE = "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 Nc6 Nxe5"
SOLO = "e3 e5 Nf3 d6 Bc4 Bg4 Nc3 e4 Ne5 Bxd1 Bxf7 Ke7 Nd5"
PIN = "e4 e5 Nf3 Nc6 Bc4 d6 O-O Bg4 d4 exd4 e5 dxe5 Qe2 a6 Nxe5 Nxe5 Qxg4"
BACK = "e4 e5 Nf3 Nf6 Nxe5 Nxe4 d3 Nf6 d4 Bb4 c3 Ba5 Nf3 O-O Bd3 Re8 Be3 d6 O-O Nd5 Re1 Qf6 Bf4 h6 Rxe8"
SCHOLAR = "e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7"


def board(line):
    b = chess.Board()
    for s in line.split():
        if b.outcome() or s in ("--", "Z0", "0000", "@@@@"):
            raise ValueError(f"Cannot continue a finished game or use a null move ({s}).")
        b.push_san(s)
    return b


def notation(b):
    return b.root().variation_san(b.move_stack)


def names(squares):
    return [chess.square_name(s) for s in squares]


def decode(b, word):
    """Illegal attempts never go on the actual board. Recover origin only when explicit or unique."""
    token = re.sub(r"^\d+\.{1,3}|^\.{3}", "", word.rstrip("+#"))
    if re.fullmatch(r"[a-h][1-8][a-h][1-8][nbrq]?", token):
        return chess.Move.from_uci(token)
    try:
        m = b.parse_san(token)
        if m:
            return m
    except chess.AmbiguousMoveError:
        raise ValueError("Which piece? Include its starting square.") from None
    except chess.IllegalMoveError:
        q = re.fullmatch(r"([KQRBN])x?([a-h][1-8])", token)
        if q:
            role = chess.PIECE_SYMBOLS.index(q[1].lower())
            to = chess.parse_square(q[2])
            sources = [s for s in b.pieces(role, b.turn) if to in b.attacks(s)]
            if len(sources) == 1:
                return chess.Move(sources[0], to)
    except chess.InvalidMoveError:
        pass
    raise ValueError(f"Please give the origin and destination of {word!r}, e.g. e2e4.")


def forecast(b, words):
    """Return the legal prefix, first attempted illegal move and any untested tail."""
    b = b.copy()
    tokens = words.split()
    for index, word in enumerate(tokens):
        if word.endswith("#") and index + 1 < len(tokens):
            raise ValueError(
                "A # ends the line. Give your earlier thought without later annotations."
            )
        m = decode(b, word)
        if m not in b.legal_moves:
            return b, m, tokens[index + 1 :]
        if b.outcome():
            raise ValueError("This game is already over.")
        b.push(m)
    return b, None, []


def witness(b, m):
    """A king's destination must be tested *after* vacating its origin.
    Unlike recapture legality, attacks on a king include pinned pieces.
    Return no guessed explanation for non-pseudo-legal failures.
    """
    if b.is_legal(m):
        return {"legal": True}
    if not b.is_pseudo_legal(m):
        return {"legal": False, "cause": "shape, occupancy or special move rules"}
    copy = b.copy(stack=False)
    who = b.turn
    copy.push(m)
    k = copy.king(who)
    return {
        "legal": False,
        "king": chess.square_name(k),
        "attackers": names(copy.attackers(not who, k)),
    }


def takers(b, to):
    return [m for m in b.generate_legal_captures() if m.to_square == to]


def changed(a, b):
    return names(s for s in chess.SQUARES if a.piece_at(s) != b.piece_at(s))


def inventory(b):
    return Counter(p.symbol() for p in b.piece_map().values())


@dataclass(frozen=True)
class Study:
    name: str
    source: str
    claim: str  # escape, capture, safe
    uci: str
    # Restrict the intervention to an action or explicitly permitted contextual plies.
    # 1-indexed from initial position. The rest of the student's line is locked.
    editable: tuple
    meaning: str  # same actor, same captured object, free
    note: str

    def answer(self, b):
        m = chess.Move.from_uci(self.uci)
        if self.claim == "safe":
            return not takers(b, m.to_square)
        return b.is_legal(m)

    def comparable(self, base, b):
        m = chess.Move.from_uci(self.uci)
        if b.turn != base.turn or b.piece_at(m.to_square) != base.piece_at(m.to_square):
            return False
        if self.claim == "escape":
            # Same check, same side, same king. The new move must be the only escape.
            return (
                b.is_check()
                and b.checkers() == base.checkers()
                and all(base.piece_at(s) == b.piece_at(s) for s in b.checkers())
                and b.king(b.turn) == m.from_square
                and list(b.legal_moves) == [m]
            )
        if self.claim == "capture":
            # Preserve the geometric attack, but change whether the piece can leave.
            return (
                not b.is_check()
                and b.piece_at(m.from_square) == base.piece_at(m.from_square)
                and b.is_pseudo_legal(m)
                and not takers(b, m.to_square)
                and b.is_pinned(b.turn, m.from_square)
            )
        if self.claim == "safe":
            return not b.is_check() and not b.is_game_over()
        raise ValueError(self.claim)


STUDIES = [
    Study(
        "escape",
        BLACK + " Bxf7 Ke7 Nd5",
        "escape",
        "e7d7",
        (9,),
        "actor",
        "The knight on e5 guards d7. The knight on d5 gives check.",
    ),
    Study(
        "one-knight",
        SOLO,
        "escape",
        "e7d7",
        (9,),
        "actor",
        "An equal-material control for the landing square of the first knight.",
    ),
    Study(
        "last-capture",
        WHITE + " Nxe5 Qxg4",
        "safe",
        "e5g4",
        (10,),
        "object",
        "After the knight lands on e5 it can immediately capture the queen.",
    ),
    Study(
        "pinned-defender",
        PIN,
        "capture",
        "e5g4",
        tuple(range(1, 15)),
        "free",
        "A knight can attack g4 geometrically and lack a legal capture there.",
    ),
    Study(
        "back-rank",
        BACK,
        "escape",
        "g8h7",
        tuple(range(1, 25, 2)),
        "actor",
        "The bishop on d3 covers h7 from across the board.",
    ),
    Study(
        "queen-check",
        SCHOLAR,
        "escape",
        "e8f7",
        (5,),
        "actor",
        "A queen giving check on f7 is protected by the bishop on c4.",
    ),
]


def signature(b, m):
    return (b.piece_type_at(m.from_square), m.to_square, b.is_capture(m), m.promotion)


def repair(study, semantic=True):
    """Enumerate one edited ply, then replay the rest exactly or by unambiguous role.
    The scored answer is a rule fact, never an assertion that the move is best.
    """
    base = board(study.source)
    hist = base.move_stack
    starts = []
    replay = base.root()
    for m in hist:
        starts.append(replay.copy())
        replay.push(m)
    counts = Counter()
    candidates = []
    for ply in study.editable:
        i = ply - 1
        before = starts[i]
        original = hist[i]
        for edit in sorted(before.legal_moves, key=lambda m: m.uci()):
            if edit == original:
                continue
            counts["enumerated"] += 1
            if study.meaning == "actor" and edit.from_square != original.from_square:
                continue
            if study.meaning == "object" and (
                edit.to_square != original.to_square or not before.is_capture(edit)
            ):
                continue
            counts["permitted"] += 1
            new = before.copy()
            new.push(edit)
            adjusted = []
            for j in range(i + 1, len(hist)):
                old = hist[j]
                if new.is_game_over():
                    break
                target = signature(starts[j], old)
                if new.is_legal(old) and signature(new, old) == target:
                    move = old
                elif semantic:
                    options = [x for x in new.legal_moves if signature(new, x) == target]
                    if len(options) != 1:
                        break
                    move = options[0]
                    adjusted.append({"ply": j + 1, "from": old.uci(), "to": move.uci()})
                else:
                    break
                new.push(move)
            else:
                counts["replayed"] += 1
                if study.answer(new) == study.answer(base):
                    continue
                counts["truth_flipped"] += 1
                if not study.comparable(base, new):
                    continue
                counts["comparable"] += 1
                diff = changed(base, new)
                hanging = (
                    new.piece_at(edit.to_square) == before.piece_at(edit.from_square)
                    and new.is_attacked_by(not before.turn, edit.to_square)
                    and not new.is_attacked_by(before.turn, edit.to_square)
                )
                cost = (
                    inventory(base) != inventory(new),
                    len(diff),
                    len(adjusted),
                    hanging,
                    chess.square_distance(original.to_square, edit.to_square),
                    len(hist) - i,
                    edit.uci(),
                )
                candidates.append(
                    (
                        cost,
                        new,
                        {
                            "ply": ply,
                            "was": before.san(original),
                            "now": before.san(edit),
                            "rebound": adjusted,
                            "changed_squares": diff,
                            "same_material": inventory(base) == inventory(new),
                        },
                    )
                )
    candidates.sort(key=lambda c: c[0])
    return dict(counts), candidates


def describe(study, b):
    m = chess.Move.from_uci(study.uci)
    return {
        "line": notation(b),
        "fen": b.fen(),
        "claim_true": study.answer(b),
        "witness": witness(b, m),
        "checkers": names(b.checkers()),
        "replies": (
            [b.san(x) for x in b.legal_moves]
            if b.is_check()
            else [b.san(x) for x in takers(b, m.to_square)]
        ),
    }


def audit():
    data = {}
    for s in STUDIES:
        base = board(s.source)
        counts, cands = repair(s)
        fixed_counts, fixed = repair(s, semantic=False)
        assert cands and base.is_valid()
        assert s.answer(base) == (s.claim == "capture")
        _, twin, details = cands[0]
        assert twin.is_valid() and s.answer(twin) != s.answer(base)
        data[s.name] = {
            "source": describe(s, base),
            "variation": describe(s, twin),
            "edit": details,
            "search": counts,
            "strict_uci": fixed_counts,
            "strict_uci_best_changed_squares": (
                len(fixed[0][2]["changed_squares"]) if fixed else None
            ),
        }
    return data


def evaluate(executable, nodes):
    result = {}
    with chess.engine.SimpleEngine.popen_uci(executable) as engine:
        engine.configure({"Threads": 1, "Hash": 16})
        result.update(engine=engine.id["name"], threads=1, hash_mb=16, nodes_per_position=nodes)
        lines = {
            "black_before_capture": BLACK.rsplit(" ", 1)[0],
            "black_after_capture": BLACK,
            "black_after_Ng5": BLACK.replace("Nxe5", "Ng5"),
            "white_before_Nxe5": WHITE.rsplit(" ", 1)[0],
            "white_after_Nxe5": WHITE,
            "white_after_queen_capture": WHITE + " Bxd1",
            "white_after_pawn_takes": WHITE + " dxe5 Qxg4",
            "white_after_knight_takes": WHITE + " Nxe5 Qxg4",
            "white_pinned": PIN.replace("Qe2", "Re1"),
            "white_unpinned": PIN,
        }
        for label, line in lines.items():
            b = board(line)
            engine.configure({"Clear Hash": None})
            pvs = engine.analyse(b, chess.engine.Limit(nodes=nodes), multipv=3, game=label)
            result[label] = {
                "line": notation(b),
                "pv": [
                    {
                        "score_white": str(p["score"].white()),
                        "depth": p["depth"],
                        "first_6_plies": b.variation_san(p["pv"][:6]),
                    }
                    for p in pvs
                ],
            }
    return result


def pgn(path):
    with open(path, "w", encoding="utf-8") as f:
        for index, s in enumerate(STUDIES, 1):
            twin = repair(s)[1][0][1]
            for label, b in [("A", board(s.source)), ("B", twin)]:
                game = chess.pgn.Game.from_board(b)
                game.headers.update(
                    {
                        "Event": f"Paired study {index}{label}",
                        "Site": "Local",
                        "Round": f"{index}{label}",
                        "White": "White",
                        "Black": "Black",
                    }
                )
                prompt = {
                    "escape": "Can Black escape this check? Find every legal move.",
                    "safe": "Can Black take the queen immediately?",
                    "capture": "Can Black take the queen immediately?",
                }[s.claim]
                answer = describe(s, b)["replies"]
                game.end().comment = (
                    prompt
                    + " "
                    + (
                        " ".join(answer)
                        if answer
                        else ("Checkmate." if b.is_checkmate() else "No.")
                    )
                )
                print(game, file=f, end="\n\n")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--engine", help="Optional local Stockfish executable")
    cli.add_argument("--nodes", type=int, default=180000)
    cli.add_argument("--pgn", type=Path, help="Optional PGN file of 12 worked positions")
    args = cli.parse_args()
    result = {"chess": chess.__version__, "studies": audit()}
    if args.engine:
        result["stockfish"] = evaluate(args.engine, args.nodes)
    if args.pgn:
        pgn(args.pgn)
    print(json.dumps(result, indent=2))
