"""Replay the proposed coaching lines and the composed rook stress test."""
import json
from pathlib import Path
import sys
import chess
import chess.pgn

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "human-agency"))
from geometry import ROOT as START, board, rescue, examine
from sweep import sweep


def line(fen, moves):
    b = chess.Board(fen)
    assert b.is_valid()
    for s in moves.split():
        m = b.parse_san(s)
        assert m and b.san_and_push(m) == s
    return b


def decks():
    def games(path):
        with path.open(encoding="utf-8") as handle:
            while game := chess.pgn.read_game(handle):
                assert not game.errors
                yield game

    questions = list(games(ROOT.parent / "Questions.pgn"))
    answers = list(games(ROOT.parent / "Answers.pgn"))
    assert len(questions) == len(answers) == 10
    plies = leaves = 0
    for question, answer in zip(questions, answers, strict=True):
        assert question.comment == answer.comment
        assert question.board().fen() == answer.board().fen()
        assert not question.variations and answer.variations
        stack = [answer]
        while stack:
            node = stack.pop()
            if not node.variations:
                leaves += 1
                assert node.comment
            for child in node.variations:
                assert node.board().is_legal(child.move)
                plies += 1
                stack.append(child)
    assert (plies, leaves) == (59, 29)
    print("Ten PGN questions and 29 annotated lines verified")


def main():
    decks()
    drills = json.loads((ROOT / "mentor/examples.json").read_text())
    for case in drills.values():
        b = case["fen"]
        line(b, " ".join([case["keep"], case["plan"]]))
        line(b, " ".join([case["stop"], case["plan"], case["punish"]]))
        line(b, " ".join([case["stop"], case["repair"]]))
        for start, end in case.get("alternatives", []):
            line(b, " ".join([start, case["plan"], end]))
    b = line(drills["castle"]["fen"], "d5 O-O dxc4")
    assert not any(m.to_square == chess.C4 for m in b.legal_moves)
    line(drills["bishop"]["fen"], "Bf3 R8e4 Bxe4")
    line(drills["bishop"]["fen"], "Bg4 Rc8+ Kb3")
    assert line(START, "Rxa7 Re1#").is_checkmate()
    assert examine(board(START), "Rxa7 Bxa7 Qxa7").kind == "deviation"
    assert examine(board(START), "Rxa7 Re1 Kh2").kind == "unverified"
    assert line(START, "Qxa7").legal_moves.count() == 25
    assert rescue(board(START), "Rxa7").flight == "h2"
    line(START, "Qxa7 Bxa7 Rxa7 Re1+ Kh2")
    line(START, "Qxa7 Re1+ Rxe1")
    assert sweep() == json.loads((ROOT / "human-agency/sweep.json").read_text())
    print("Three counterplay exercises and 471 variations of the rook position verified")


if __name__ == "__main__":
    main()
