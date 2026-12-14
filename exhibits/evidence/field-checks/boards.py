"""Replay two studies originally implemented in chessops and the opening examples."""
from collections import Counter
import json
from pathlib import Path
import re

import chess


BASE = Path(__file__).resolve().parents[1]


def load(folder, name):
    return json.loads((BASE / folder / name).read_text(encoding="utf-8"))


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def play(board, token):
    """Play a legal UCI move and return its canonical SAN."""
    move = board.parse_uci(token)
    require(move and not board.is_game_over(), "move after a terminal position")
    return board.san_and_push(move)


def answer_set(board, question):
    square = board.peek().to_square
    legal = sorted(list(board.legal_moves), key=lambda move: move.uci())
    kept = []
    counts = dict(total=len(legal), king=0, takeLast=0, kingTakeLast=0)
    for move in legal:
        king = board.piece_type_at(move.from_square) == chess.KING
        take = move.to_square == square and board.is_capture(move)
        counts["king"] += king
        counts["takeLast"] += take
        counts["kingTakeLast"] += king and take
        if {"other": take and not king, "exceptKing": not (king and take),
            "stay": not king, "take": take, "afterRook": take}[question]:
            kept.append(board.san(move))
    return legal, kept, counts


def personal():
    folder = "personal-protocol"
    seen = set()
    replies = plies = recorded_witnesses = 0
    for deck, receipt in [("examples", "rules-receipt"), ("later", "later-receipt")]:
        inputs = load(folder, deck + ".json")
        record = load(folder, receipt + ".json")
        require(list(inputs) == [r["question"] for r in record["results"]], deck)
        for group in record["results"]:
            question = group["question"]
            sets = []
            rows = list(zip(inputs[question], group["boards"], strict=True))
            require(len(rows) == 2, question)
            for index, (item, expected) in enumerate(rows):
                board = chess.Board()
                for token in item["moves"]:
                    last = play(board, token)
                    plies += 1
                key = tuple(board.fen().split()[:4])
                require(key not in seen, "repeated exercise")
                seen.add(key)
                legal, witness, counts = answer_set(board, question)
                if question in ("other", "exceptKing"):
                    require(counts["kingTakeLast"] == 1, "king cannot capture")
                require(bool(witness) == (index == 0), "wrong witness polarity")
                result = dict(fen=board.fen(), anchor=last, witness=witness,
                              legal=[board.san(m) for m in legal],
                              fish=[m.uci() for m in legal])
                sets.append(set(result["fish"]))
                replies += len(legal)
                require(len(item["horizon"]) == 2, "wrong horizon length")
                result["horizon"] = [play(board, u) for u in item["horizon"]]
                plies += len(item["horizon"])
                recorded_witnesses += result["horizon"][0] in witness
                require(result == expected, f"{deck} {question} board {index + 1}")
            if question != "afterRook":
                require(sets[0] > sets[1] and len(sets[0] - sets[1]) == 1,
                        f"{question} should add exactly one reply")
    require((len(seen), plies, replies) == (16, 226, 151), "wrong exercise totals")
    require(recorded_witnesses == 7, "unexpected count of recorded witnesses")

    text = (BASE / folder / "blind/worksheet.md").read_text(encoding="utf-8")
    start = re.search(r"`([rnbqkpRNBQKP1-8/]+ [wb] [^\n`]+)`", text).group(1)
    counts = []
    for row in load(folder, "route-receipt.json"):
        board = chess.Board(start)
        for san in row["query"]["line"]:
            require(play(board, board.parse_san(san).uci()) == san, "route line")
        _, witnesses, totals = answer_set(board, row["query"]["test"])
        require(totals == row["legal"], "incorrect legality counts")
        require(len(witnesses) == row["confirmed"], "incorrect witness count")
        require(sorted(r["san"] for r in row["gradedWitnesses"]) == sorted(witnesses),
                "wrong set of graded witnesses")
        counts.append(len(witnesses))
    require(counts == [1, 2, 1, 0], "unexpected worksheet results")
    print(f"Personal protocol   {len(seen)} boards, {plies} replayed plies,"
          f" {replies} legal replies, 4 worksheet questions")


def knight():
    folder = "agent-trial"
    record = load(folder, "discovery.json")
    kinds = Counter()
    replies = continuations = 0
    boards = set()
    for row in record["cases"]:
        board = chess.Board(row["fen"])
        key = tuple(board.fen().split()[:4])
        require(board.is_valid() and board.is_check() and key not in boards, row["fen"])
        boards.add(key)
        probe = chess.Move.from_uci(row["uci"])
        require(probe.uci() == "g7f6" and board.turn == chess.BLACK and
                board.piece_type_at(probe.from_square) == chess.PAWN and
                board.piece_type_at(probe.to_square) == chess.KNIGHT, "wrong capture question")
        require(board.is_pseudo_legal(probe), "pawn capture must be geometrically possible")
        if board.is_legal(probe):
            kind = "legal"
        else:
            simulation = board.copy()
            simulation.push(probe)
            checkers = simulation.attackers(simulation.turn, simulation.king(board.turn))
            kind = "second_check" if checkers & board.checkers() else "pin"
        moves = sorted(m.uci() for m in board.legal_moves)
        require(moves == sorted(r["uci"] for r in row["replies"]), row["fen"])
        for reply in row["replies"]:
            replies += 1
            require(play(board, reply["uci"]) == reply["san"], "defense notation")
            legal = list(board.legal_moves)
            winners = sorted(board.san(m) for m in legal if board.san(m).endswith("#"))
            require(len(legal) == reply["moves"], "missing continuation")
            require(winners == sorted(reply["mate"]), "wrong set of mating moves")
            if probe.uci() == reply["uci"] and winners:
                kind = "mate"
            continuations += len(legal)
            board.pop()
        require(row["kind"] == kind, "unexpected question category")
        require(all(r["mate"] for r in row["replies"]) == row["mateEveryReply"],
                "universal mate claim")
        kinds[kind] += 1
    require(kinds == record["counts"], "wrong category totals")
    require((len(boards), replies, continuations) == (12, 32, 1277), "wrong tree size")
    require(replies == record["replyBranches"] and continuations == record["movesChecked"],
            "wrong stored totals")

    tree = load(folder, "rewind-14.json")
    defended = 0
    for case in [tree["actual"], *tree["alternatives"]]:
        board = chess.Board(tree["fen"])
        for san in (case["first"], case["threat"]):
            require(play(board, board.parse_san(san).uci()) == san, "branch notation")
        require(sorted(m.uci() for m in board.legal_moves) ==
                sorted(r["uci"] for r in case["defenses"]), "missing defense")
        for reply in case["defenses"]:
            require(play(board, reply["uci"]) == reply["reply"], "reply notation")
            finish = chess.Move.from_uci("d3h7")
            result = board.san(finish) if board.is_legal(finish) else None
            require(result == reply["continuation"], "wrong queen route")
            require(reply["mate"] == bool(result and result.endswith("#")), "mate status")
            defended += 1
            board.pop()
        require(case["universal"] == all(r["mate"] for r in case["defenses"]), "scope")
    require(defended == 47, "missing branch in rewind example")
    print(f"Knight study   {len(boards)} boards, {replies} replies,"
          f" {continuations:,} continuations, {defended} defenses in the rewind example")


def engine_line(board, move, line):
    tokens = re.sub(r"\b\d+\.{1,3}\s*", "", line).split()
    require(tokens and tokens[0] == board.san(board.parse_uci(move)), "engine root")
    cursor = board.copy()
    for token in tokens:
        require(play(cursor, cursor.parse_san(token).uci()) == token, "engine continuation")
    return len(tokens)


def openings():
    """Check the two opening illustrations and every stored short engine line."""
    lines = plies = boards = choices = 0
    for example in load("testbed", "evidence/examples.json"):
        game = chess.Board()
        for san in example["parent"].split():
            require(play(game, game.parse_san(san).uci()) == san, "opening parent")
        require([b["role"] for b in example["branches"]] == ["game", "question", "future"],
                "opening roles")
        require(len({b["reply"] for b in example["branches"]}) == 3, "repeated opponent move")
        for row in example["branches"]:
            board = game.copy()
            san = row["reply"]
            require(play(board, board.parse_san(san).uci()) == san, "opponent move")
            require(board.fen() == row["fen"], "opening FEN")
            legal = {move.uci(): board.san(move) for move in board.legal_moves}
            require(legal == row["legal"], "opening moves")
            require(legal.keys() == row["maia"].keys() == row["all_moves"].keys(),
                    "forecast or score coverage")
            boards += 1
            choices += len(legal)
            for record in ("deep", "focused"):
                for move, info in row[record].items():
                    plies += engine_line(board, move, info["line"])
                    lines += 1
    require((boards, choices, lines, plies) == (6, 182, 49, 284), "wrong opening totals")
    print(f"Opening forecast   {boards} boards, {choices} moves,"
          f" {lines} engine lines and {plies} legal plies")

    study = load("testbed", "evidence/history.json")
    model = load("testbed", "evidence/history_model.json")
    routes = {r["order"] for r in study["routes"]}
    require(len(routes) == len(study["routes"]) == 4, "move orders")
    for route in routes:
        board = chess.Board()
        for token in route.split():
            require(play(board, board.parse_san(token).uci()) == token, "opening route")
        require(board.fen() == study["fen"] == model["fen"], "transposition")
        require(board.parse_san("Nxe5").uci() == study["candidate"] == model["move"],
                "transposition candidate")
    lengths = [engine_line(board, move, info["line"]) for search in ("engine", "focused")
               for move, info in model[search].items()]
    require((len(lengths), sum(lengths)) == (9, 58), "transposition line counts")
    print(f"Transposition   {len(routes)} orders, {len(lengths)} lines, {sum(lengths)} plies")


if __name__ == "__main__":
    personal()
    knight()
    openings()
