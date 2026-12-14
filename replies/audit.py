"""Recalculate this chapter's position counts from positions.csv.

Use Python 3.10+ and the chess 1.11.2 package. No engine is needed for the
tabulation. The file contains positions in sorted order. It deliberately has
no player, game or time identifiers. Counts of distinct games are not
recoverable from the file.

The starting FEN and all moves use standard chess. Moves are UCI coordinates.
first is the recommended move. A is the reply in its saved line. B is the
fresh first reply after playing first. S was the continuation against A.
T was the continuation against B. ranked lists the fresh replies in order.
good is the Best/Good subset. rank_A and fresh_A use the full list of scored
candidates, with a blank when A was absent.

For disagreements, grade_S_A and grade_S_B come from independently grading S
on the two reply boards with Stockfish 18 lite depth 10 and five lines.
outside_S_* is 1 for an extra search when S was missing from its local five.
lite_top_* is the new first choice on each board. common is the first
coordinate move in the intersection of local Best/Good candidates, ordered
by lower worst score loss, lower rank sum, then UCI.

depth14_A and depth14_B test S on the same eligible boards at depth 14.
The repeat and D14 rows in controls.csv instead use their own depth's
choices and follow-ups. Their grades are present only on strict transfers.

When A and B agree and a three-reply comparison was selected, alternate
names the second reply used for the comparison. For these rows only, B
in the reference column names refers to that alternate.

best_cp_R, best_cp_A, best_cp_B and matching best moves are the separate
Stockfish 17.1 references after first, A and the compared reply. Each is in centipawns for
the side to move. cp_S_A etc. score a named move from the mover's side.
Use the local best score when the move was already first, otherwise negate
the search after playing it. Mates map to signed 100*(21-min(10,distance)).
The reference does not establish the value of every possible move.
Optionally run python audit.py --engine /path/to/stockfish --limit 5 to
repeat the references on the first five scored positions in file order.
Use --limit 0 to check all scored rows. This may take many minutes.
"""
import argparse
import csv
import math
from collections import Counter
from pathlib import Path

import chess


def legal(board, uci):
    return bool(uci and board.is_legal(chess.Move.from_uci(uci)))


def play(board, uci):
    trial = board.copy(stack=False)
    trial.push_uci(uci)
    return trial


def details(parent, reply, board, uci):
    move = chess.Move.from_uci(uci)
    victim = None
    if board.is_capture(move):
        square = move.to_square
        if board.is_en_passant(move):
            square += -8 if board.turn else 8
        prior = chess.Move.from_uci(reply)
        source = prior.from_square if prior.to_square == square else square
        if parent.is_castling(prior):
            base = chess.A1 if parent.turn else chess.A8
            kingside = parent.is_kingside_castling(prior)
            if square == base + (5 if kingside else 3):
                source = base + (7 if kingside else 0)
        victim = square, source, board.piece_at(square)
    return (board.piece_at(move.from_square), victim, move.promotion,
            board.is_castling(move), board.is_en_passant(move))


def mate_in_one(board):
    return any(board.gives_check(m) and play(board, m.uci()).is_checkmate()
               for m in board.legal_moves)


def compare(parent, reply_a, reply_b, continuation):
    a, b = play(parent, reply_a), play(parent, reply_b)
    assert legal(a, continuation)
    if not legal(b, continuation):
        return "illegal"
    if details(parent, reply_a, a, continuation) != details(parent, reply_b, b, continuation):
        return "target changed"
    x, y = play(a, continuation), play(b, continuation)
    if x.is_check() != y.is_check() or x.outcome() != y.outcome():
        return "check changed"
    if mate_in_one(y) and not mate_in_one(x):
        return "new mate in one"
    return "same move"


def chance(cp):
    return 1 / (1 + math.exp(-0.00368208 * max(-1000, min(1000, cp))))


def status(best, played, top, strict_cp=False):
    if played == "":
        return "missing"
    best, played = int(best), int(played)
    if top:
        return "sound"
    delta = chance(best) - chance(played)
    if strict_cp:
        return "sound" if best - played <= 50 or played >= 1100 else "outside"
    if delta >= 0.10 or (best - played >= 300 and played < 1100):
        return "serious"
    return "sound" if delta < 0.05 else "inaccuracy"


def independent(row, strict_cp=False):
    result = {}
    for letter in "AB":
        chosen = row["alternate"] if letter == "B" and row["alternate"] else row[letter]
        result[letter] = status(row["best_cp_R"], -int(row["best_cp_" + letter]),
                                row["best_R"] == chosen, strict_cp)
        for move in ["S", "T", "common"]:
            result[move + letter] = status(
                row["best_cp_" + letter], row[f"cp_{move}_{letter}"],
                row["best_" + letter] == row[move], strict_cp)
    return result


def ok(row, *labels):
    return all(row[label] == "sound" for label in labels)


def recheck(rows, path, limit):
    import chess.engine

    engine = chess.engine.SimpleEngine.popen_uci(path, timeout=240)
    cache = {}
    differences = checked = 0

    def search(board):
        fen = board.fen()
        if fen not in cache:
            engine.configure({"Clear Hash": None})
            info = engine.analyse(chess.Board(fen), chess.engine.Limit(nodes=120_000))
            score = info["score"].pov(board.turn)
            value = score.score()
            if score.is_mate():
                distance = score.mate()
                value = (21 - min(abs(distance), 10)) * (100 if distance > 0 else -100)
            cache[fen] = value, info["pv"][0].uci()
        return cache[fen]

    try:
        engine.configure({"Threads": 1, "Hash": 16})
        selected = [r for r in rows if r["best_R"]]
        for row in selected[:limit or None]:
            f = play(chess.Board(row["fen"]), row["first"])
            branches = {"R": f, "A": play(f, row["A"]), "B": play(f, row["alternate"] or row["B"])}
            for letter, board in branches.items():
                score, best = search(board)
                differences += (score, best) != (int(row["best_cp_" + letter]), row["best_" + letter])
                checked += 1
                if letter == "R":
                    continue
                for column in ("S", "T", "common"):
                    saved = row[f"cp_{column}_{letter}"]
                    if not saved:
                        continue
                    after = play(board, row[column])
                    if after.is_checkmate():
                        value = 2100
                    elif after.is_game_over() or after.halfmove_clock >= 100:
                        value = 0
                    elif row[column] == best:
                        value = score
                    else:
                        value = -search(after)[0]
                    checked += 1
                    differences += int(saved) != value
        print(engine.id["name"], "reference checks", checked, "differences", differences)
    finally:
        engine.quit()


def unchanged(rows, label="S", limits=(2, 3)):
    caps = {limit: Counter() for limit in limits}
    for row in rows:
        a, start = row["A"], row[label]
        if not start or not a or row["B"] != a:
            continue
        f = play(chess.Board(row["fen"]), row["first"])
        tests = []
        for rank, other in enumerate(row["ranked"].split()[:max(limits)], 1):
            if other == a or other not in row["good"].split():
                continue
            tests.append((rank, other, compare(f, a, other, start)))
        for limit, counter in caps.items():
            shortlist = [(u, t) for i, u, t in tests if i <= limit]
            if shortlist:
                counter["eligible"] += 1
                selected = next(((u, t) for u, t in shortlist if t != "same move"), None)
                if selected:
                    other, test = selected
                    counter[test] += 1
                    counter["selected"] += 1
                    if limit == 3 and label == "S" and row.get("alternate"):
                        assert row["alternate"] == other
                    if limit == 3 and label == "S":
                        row["picked"] = (row["first"], a, start, other)
    return caps


def switch_counts(sample, rows, column_a, column_b):
    strict = [r for r in rows if r.get(column_a) and r.get(column_b)]
    original = [r for r in strict if r[column_a] in {"Best", "Good"}]
    print(sample, "strict transfers", len(strict), "accepted on A", len(original),
          "then on B", Counter(r[column_b] for r in original))


def run(rows):
    sound = {"Best", "Good"}
    transfers = Counter()
    split = []
    disjoint = 0
    hidden_captures = 0
    alternatives = Counter()
    for row in rows:
        f = play(chess.Board(row["fen"]), row["first"])
        a, b, s = row["A"], row["B"], row["S"]
        if a and b and a != b:
            split.append(row)
            left, right = play(f, a), play(f, b)
            disjoint += set(left.legal_moves).isdisjoint(right.legal_moves)
            test = compare(f, a, b, s) if s else "missing"
            if test == "target changed":
                move = chess.Move.from_uci(s)
                hidden_captures += left.san(move) == right.san(move)
            transfers[test] += 1
            row["strict"] = test in {"same move", "new mate in one"}
            row["app_both"] = all(row["grade_S_" + k] in sound for k in "AB")
            row["different_continuations"] = bool(s and row["T"] and s != row["T"])
            row["strict_common"] = bool(row["common"]) and compare(
                f, a, b, row["common"]) in {"same move", "new mate in one"}
        if row["fresh_A"] in sound and s:
            opts = [candidate for candidate in row["good"].split() if candidate != a]
            tests = [compare(f, a, candidate, s) for candidate in opts]
            if b != a and tests and tests[0] != "same move":
                alternatives["changed top"] += 1
            if tests and tests[0] != "same move":
                alternatives["first alternative"] += 1
            if any(t != "same move" for t in tests):
                alternatives["any listed alternative"] += 1
                if a == b:
                    alternatives["including unchanged top"] += 1
    print("Review moments, changed top", len(rows), len(split))
    print("No common legal move", disjoint)
    print("Same notation, different piece captured", hidden_captures)
    print("Fresh grade of A", Counter(r["fresh_A"] or "absent" for r in split))
    print("Saved move replay", transfers)
    print("Rule differences with both replies rated sound", alternatives)
    print("Top reply unchanged", sum(bool(r["A"]) and r["A"] == r["B"] for r in rows))
    for label in ("S", "T"):
        for limit, counter in unchanged(rows, label, (2, 3, 5)).items():
            print("Unchanged reply, continuation", label, "cap", limit, counter)
    print("Same two PV continuations", sum(bool(r["S"]) and r["S"] == r["T"] for r in split))
    print("Same new D10 first choice", sum(r["lite_top_A"] == r["lite_top_B"] for r in split))
    print("Any shared D10 Best/Good choice", sum(bool(r["common"]) for r in split))
    print("Extra searches after S", [sum(r["outside_S_" + k] == "1" for r in split) for k in "AB"])
    strict = [r for r in split if r["strict"]]
    app = [r for r in strict if r["grade_S_A"] in sound]
    print("Strict transfers, graded sound on A", len(strict), len(app))
    print("Their D10 grades on B", Counter(r["grade_S_B"] for r in app))
    print("D10 sound on both despite different line moves",
          sum(r["app_both"] and r["S"] != r["T"] for r in app))
    if any(r.get("depth14_A") for r in strict):
        switch_counts("D14 fixed boards", strict, "depth14_A", "depth14_B")
        shifts = Counter((r["grade_S_B"] in sound, r["depth14_B"] in sound) for r in strict)
        print("Fixed B boards, passed at D10 and D14 respectively", shifts)
        for key in ("grade_S_B", "depth14_B"):
            agreement = sum((r[key] in sound) == ok(independent(r), "SB") for r in strict)
            print(key, "fixed B boards matching the reference", agreement)
    changed = [r for r in rows if r["alternate"] and compare(
        play(chess.Board(r["fen"]), r["first"]), r["A"], r["alternate"], r["S"]
    ) in {"target changed", "check changed"}]
    print("Added target or check changes", len(changed),
          Counter(independent(r)["SB"] for r in changed))
    for cp in [False, True]:
        print("Independent rule", "within 50 cp or still mating" if cp else "app boundaries")
        reference = [{**r, **independent(r, cp)} for r in split if r["best_R"]]
        print("Reference disagreements", len(reference))
        defended = [r for r in reference if ok(r, "A", "B")]
        kept = [r for r in defended if r["strict"] and ok(r, "SA")]
        print("Both replies sound", len(defended))
        print("Strict, with S sound on A", len(kept), "on B", Counter(r["SB"] for r in kept))
        different = [r for r in kept if r["different_continuations"]]
        print("Of these, different line moves", len(different),
              "and S still sound on B", sum(ok(r, "SB") for r in different))
        shared = [r for r in defended if r["strict_common"]]
        print("Shared D10 proposal with same target and check", len(shared),
              "sound on both", sum(ok(r, "commonA", "commonB") for r in shared))
        matched = [r for r in defended if r["strict"] and r["S"] == r["T"]]
        print("Identical PV continuation with same target and check", len(matched),
              "sound on both", sum(ok(r, "SA", "SB") for r in matched))
        offered = [r for r in reference if r["strict"] and r["app_both"]]
        print("D10 accepted both S, independently accepted both S", len(offered),
              sum(ok(r, "SA", "SB") for r in offered))
        if not cp:
            print("Serious in at least one reference", sum("serious" in (r["SA"], r["SB"]) for r in offered))
            severe = [r for r in reference if r["strict"] and r["grade_S_A"] in sound
                      and r["grade_S_B"] in {"Mistake", "Blunder"}]
            print("D10 serious switches", len(severe), Counter(r["SB"] for r in severe))
        for move in ["S", "T", "common"]:
            print(move, "works on both among sound replies",
                  sum(ok(r, move + "A", move + "B") for r in defended))
        for limit in (2, 3):
            extra = [independent(r, cp) for r in rows if r["alternate"]
                     and r["alternate"] in r["ranked"].split()[:limit]]
            print("Added cases with cap", limit, len(extra),
                  "both replies sound", sum(ok(r, "A", "B") for r in extra),
                  "including original continuation", sum(ok(r, "A", "B", "SA") for r in extra))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Recompute reply comparisons")
    parser.add_argument("--engine", help="Optional local Stockfish executable")
    parser.add_argument("--limit", type=int, default=5, help="Reference rows to repeat, 0 for all")
    options = parser.parse_args()
    with Path(__file__).with_name("positions.csv").open(encoding="utf-8", newline="") as file:
        primary = list(csv.DictReader(file))
    run(primary)
    if options.engine:
        recheck(primary, options.engine, options.limit)
    controls = Path(__file__).with_name("controls.csv")
    if controls.exists():
        with controls.open(encoding="utf-8", newline="") as file:
            data = list(csv.DictReader(file))
        for sample in sorted(set(d["sample"] for d in data)):
            rows = [d for d in data if d["sample"] == sample]
            print(sample, "total positions", len(rows), "changed reply",
                  sum(bool(r["A"] and r["B"]) and r["A"] != r["B"] for r in rows))
            for k, v in unchanged(rows).items():
                print(sample, "cap", k, v)
            switch_counts(sample, rows, "grade_S_A", "grade_S_B")
            if sample == "D14":
                index = {r["fen"]: r for r in primary}
                paired = [(index[r["fen"]], r) for r in rows]
                print("Same boards at D10, changed reply",
                      sum(bool(r["A"] and r["B"]) and r["A"] != r["B"] for r, _ in paired))
                shared = [(x, y) for x, y in paired if x.get("picked") and y.get("picked")]
                print("Three slots at D10", sum(bool(x.get("picked")) for x, _ in paired),
                      "selected at both depths", len(shared),
                      "all moves identical", sum(x["picked"] == y["picked"] for x, y in shared))
