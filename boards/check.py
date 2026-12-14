"""Match the 14 diagrams to their starting positions and verify the examples."""
import json
from pathlib import Path
import re
import struct
from urllib.parse import unquote

import chess
import chess.pgn

BASE = Path(__file__).resolve().parent
POSITIONS = json.loads((BASE / "positions.json").read_text(encoding="utf-8"))
TEXT = (BASE / "README.md").read_text(encoding="utf-8")
ORDER = ["11", "12", "13", "14"] + [f"{i:02}" for i in range(1, 11)]


def position(number, moves=""):
    board = chess.Board(POSITIONS[f"{number:02}"] if number else chess.STARTING_FEN)
    assert board.is_valid()
    for san in moves.split():
        move = board.parse_san(san)
        assert board.san(move) == san
        board.push(move)
    return board


def replies(board):
    return {board.san(m) for m in board.legal_moves}


def check_figures():
    assert set(POSITIONS) == set(ORDER)
    assert re.findall(r"!\[.*?\]\((\d+)\.png\)", TEXT) == ORDER
    links = re.findall(r"#/board\?fen=(.*?)\)", TEXT)
    assert [unquote(link) for link in links] == [POSITIONS[i] for i in ORDER]
    assert TEXT.count("<details>") == TEXT.count("</details>") == 14
    for name in ORDER:
        raw = (BASE / (name + ".png")).read_bytes()
        assert raw[:8] == b"\x89PNG\r\n\x1a\n"
        assert struct.unpack(">II", raw[16:24]) == (704, 704)
        board = position(int(name))
        assert board.fen() == POSITIONS[name] and any(board.legal_moves)
    for filename in ("Questions.pgn", "Answers.pgn"):
        with (BASE.parent / "exhibits" / filename).open(encoding="utf-8") as games:
            for i in range(1, 11):
                game = chess.pgn.read_game(games)
                assert game and not game.errors and int(game.headers["Round"]) == i
                assert game.board().fen() == POSITIONS[f"{i:02}"]
            assert chess.pgn.read_game(games) is None


def check_evasions():
    cases = [
        (2, "Bxf7+", {"Kh8", "Kxf7", "Rxf7"}, (True, True, False)),
        (0, "e4 e5 Bc4 Nf6 Bxf7+", {"Ke7", "Kxf7"}, (False, False, False)),
        (0, "e4 d5 Bb5+", {"c6", "Bd7", "Nc6", "Nd7", "Qd7"}, (False, True, False)),
        (0, "e4 c5 Bc4 Nc6 Bxf7+", {"Kxf7"}, (False, False, True)),
    ]
    for number, (root, line, expected, answers) in enumerate(cases, 11):
        board = position(root, line)
        assert board.fen() == POSITIONS[str(number)] and board.is_check()
        assert replies(board) == expected
        king = board.king(board.turn)
        checker, = board.checkers()
        actual = (
            any(m.to_square == checker and m.from_square != king for m in board.legal_moves),
            any(m.from_square != king for m in board.legal_moves),
            all(m.from_square == king and m.to_square == checker for m in board.legal_moves),
        )
        assert actual == answers
    after = position(11, "Rxf7")
    assert after.legal_moves.count() == 29 and all(m.to_square != chess.F7 for m in after.legal_moves)


def check_lines():
    assert position(1, "Rxa7 Re1#").is_checkmate()
    assert replies(position(1, "Qxa7 Bxa7 Rxa7 Re1+")) == {"Kh2"}
    position(1, "Qxa7 Re1+ Rxe1")
    for reply in replies(position(2, "Bxf7+")):
        board = position(2, f"Bxf7+ {reply}")
        assert {board.san(m) for m in board.legal_moves if board.is_capture(m)} == {"axb4"}
    assert "Rxf3" not in replies(position(2, "axb4 exf3 Qxf3"))
    position(2, "Bxf7+ Rxf7 axb4 exf3 Qxf3 Rxf3")
    position(2, "Bxf7+ Rxf7 axb4 exf3 gxf3")
    assert replies(position(3)) == {"Ke7", "Kxf7", "Nxf7"}
    assert replies(position(4)) == {"Ke7", "Kxf7"}
    for number in (3, 4):
        position(number, "Kxf7 Qxd8")
    evasions = replies(position(5, "Ba6 Nf6+"))
    assert evasions == {"Bxf6", "gxf6", "Kh8"}
    for reply in evasions:
        assert position(5, f"Ba6 Nf6+ {reply} Qh7#").is_checkmate()
    assert all(m.to_square != chess.H7 for m in position(5, "g6 Nf6+ Bxf6").legal_moves)
    assert all(m.to_square != chess.C4 for m in position(6, "d5 O-O dxc4").legal_moves)
    position(6, "d6 O-O")
    position(6, "d5 Bd3")
    position(7, "Na4 a6 Nxc5")
    position(7, "Be3 a6 Bxc5")
    position(8, "Bg4 Rc8+ Bxc8")
    assert "Bxc8" not in replies(position(8, "Bf3 Rc8+"))
    assert "Bxe4" not in replies(position(8, "Bg4 R8e4"))
    position(8, "Bf3 R8e4 Bxe4 Rxe4")
    pinned = position(9, "gxf6")
    assert pinned.is_pinned(chess.WHITE, chess.G4)
    assert chess.Move.from_uci("g4f6") not in pinned.legal_moves
    assert position(10).is_pinned(chess.BLACK, chess.G5)
    assert not position(10, "Qxf4").is_pinned(chess.BLACK, chess.G5)
    position(10, "Qxf4 gxf4")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to keep assertions enabled")
    check_figures()
    check_evasions()
    check_lines()
    print("Verified 14 diagram references, 4 complete reply sets and 10 worked positions.")
