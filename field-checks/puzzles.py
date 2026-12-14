"""Recheck capture questions and mating finishes on the archived 959 puzzles."""
from collections import Counter, defaultdict

import chess

from boards import load, play, require


def validate_finish(board, san, continuation, record):
    """Repeat the same intended finishing move after each legal defense."""
    require(record["check"] == san and board.peek().uci() == record["uci"], "starting move")
    expected = {item["uci"]: item for item in record["replies"]}
    require(set(expected) == {m.uci() for m in board.legal_moves}, "defense set")
    require(len(expected) == record["branches"] == len(record["replies"]), "branch count")
    failures = {}
    tested = 0
    for token, item in expected.items():
        require(play(board, token) == item["reply"], "defense notation")
        move = chess.Move.from_uci(continuation)
        finish = board.san(move) if board.is_legal(move) else None
        require(item["end"] == finish, "finisher")
        if not finish or not finish.endswith("#"):
            alternatives = list(board.legal_moves)
            tested += len(alternatives)
            failures[item["reply"]] = sorted(board.san(m) for m in alternatives
                                             if board.san(m).endswith("#"))
        board.pop()
    require(tested == record["otherMovesTested"], "alternative count")
    require(len(failures) == len(record["failures"]), "failure count")
    require(failures == {r["reply"]: sorted(r["differentMates"]) for r in record["failures"]},
            "alternative finishes")
    require(record["universal"] == (len(failures) == 0), "universal finish")
    return len(expected), not failures


def status(board, move):
    if board.is_legal(move):
        return "legal"
    if board.piece_type_at(move.from_square) == chess.KING:
        return "unsafe king"
    before = set(board.checkers())
    board.push(move)
    after = set(board.attackers(board.turn, board.king(not board.turn)))
    board.pop()
    require(bool(after), "no attacker after an illegal capture")
    return "check remains" if before & after else "new line"


def verify():
    puzzles = load("coach-studio", "puzzles.json")["puzzles"]
    scan = load("agent-trial", "scan.json")
    coverage = load("agent-trial", "coverage.json")
    closes = load("agent-trial", "closes.json")
    cases = load("agent-trial", "discovery.json")["cases"]
    finishes = {row["id"]: row for row in closes["records"]}
    require(len(finishes) == len(closes["records"]), "duplicate finisher")
    total = nonterminal = 0
    classes = defaultdict(Counter)
    illegal_alternatives = Counter()
    positions_with_probe, positions_with_illegal = Counter(), Counter()
    groups = defaultdict(lambda: defaultdict(Counter))
    origins = defaultdict(lambda: defaultdict(list))
    knight_cases = {}
    endings = {}
    for key, (fen, path) in puzzles.items():
        board = chess.Board(fen)
        require(board.is_valid(), "invalid puzzle position")
        for j, token in enumerate(path):
            san = play(board, token)
            if j % 2 == 0:
                continue
            total += 1
            done = board.is_game_over()
            nonterminal += not done
            if j + 2 == len(path) - 1:
                future = board.copy()
                play(future, path[j + 1])
                end = play(future, path[j + 2])
                if end.endswith("#"):
                    require(key in finishes and finishes[key]["ending"] == end, "missing finish")
                    endings[key] = validate_finish(board, san, path[j + 2], finishes[key])
            square = board.peek().to_square
            target = board.piece_type_at(square)
            if target == chess.KING:
                continue
            candidates = []
            for start in board.attackers(board.turn, square):
                role = board.piece_type_at(start)
                if role == chess.PAWN and chess.square_rank(square) in (0, 7):
                    continue
                move = chess.Move(start, square)
                label = status(board, move)
                candidates.append(label)
                if not done:
                    group = " ".join([chess.COLOR_NAMES[board.turn], chess.piece_name(role),
                                      move.uci(), chess.piece_name(target), san])
                    groups["pairsAll"][group][label] += 1
                    origins["pairsAll"][group].append(key)
                    if j == 1:
                        groups["pairsFirst"][group][label] += 1
                        origins["pairsFirst"][group].append(key)
                        if group == "black pawn g7f6 knight Nf6+":
                            knight_cases[key] = board.fen()
            for name, take in (("all", True), ("first", j == 1),
                               ("nonterminal", not done),
                               ("firstNonterminal", j == 1 and not done)):
                if take:
                    classes[name].update(candidates)
                    positions_with_probe[name] += bool(candidates)
                    positions_with_illegal[name] += any(c != "legal" for c in candidates)
                    if "legal" in candidates:
                        illegal_alternatives[name] += sum(c != "legal" for c in candidates)
    require(knight_cases == {r["id"]: r["fen"] for r in cases} and len(knight_cases) == 12,
            "unexpected knight exercise origins")
    require((len(puzzles), total, nonterminal) ==
            (scan["puzzles"], scan["solutionPositions"], scan["nonterminalSolutionPositions"]),
            "puzzle counts")
    for name, counts in classes.items():
        require(counts == scan[name]["status"], name)
        require(sum(counts.values()) == scan[name]["probes"], name)
        require(illegal_alternatives[name] == scan[name]["illegalWithLegalAlternative"], name)
        require(positions_with_probe[name] == scan[name]["positionsWithProbe"], name)
        require(positions_with_illegal[name] == scan[name]["positionsWithIllegal"], name)
    for name, buckets in groups.items():
        mixed = {key: dict(v) for key, v in buckets.items() if "legal" in v and len(v) > 1}
        check = coverage[name]
        require(mixed == {row["k"]: row["tally"] for row in check["examples"]}, name)
        require(len(mixed) == check["groupsWithOppositeLabels"] == len(check["examples"]), name)
        touched = []
        for row in check["examples"]:
            keys = origins[name][row["k"]]
            require(sorted(keys) == sorted(row["ids"]), "mismatched pair origins")
            touched.extend(keys)
        require(len(touched) == check["probesWithMatches"] and
                len(set(touched)) == check["idsWithMatches"], "paired capture totals")
    require(endings.keys() == finishes.keys(), "finish inventory")
    multi = [same for n, same in endings.values() if n > 1]
    require((len(endings), len(multi), sum(multi)) == (233, 49, 33), "finish tally")
    print(f"Puzzle replay   {len(puzzles)} puzzles, {total:,} positions,"
          f" {sum(classes['all'].values()):,} capture probes, {len(endings)} mating finishes")


if __name__ == "__main__":
    verify()
