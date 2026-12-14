"""Verify the move comparisons in this chapter.

Python 3.10+ with chess 1.11.2. Run python examples.py to check the rules only.
Pass --engine /path/to/stockfish to repeat the estimates with a local executable.
The estimates in the text use Stockfish 17.1, one thread, 16 MB, 1,048,576
nodes for each board. The rules checks are independent of those estimates.
"""
import argparse

import chess

PIN = "r1b3k1/pppq1rpp/2n5/2R5/3Pp3/4B3/1P3PPP/3Q1RK1 w - - 4 18"
GUARD = "4r1k1/1R3p1p/3r3n/3p2p1/5P1q/P1Q1P2P/1P3PK1/1B1R4 w - - 0 35"
KNIGHT = "r1b1kb1r/2q2ppp/2N1pn2/2pp4/4P3/1RN5/P4PPP/3QKB1R b Kkq - 0 14"
CHECK = "2r5/p2N1p1p/1p1QbBpk/8/5p2/P6P/4qPP1/3R2K1 w - - 0 26"
NO_COMMON = "rnbqkb1r/pp3pp1/3p3p/2pNp3/2B1n3/3P1N1P/PPP2PP1/R1BQK2R b KQkq - 0 7"


def play(board, moves):
    result = board.copy(stack=False)
    for token in moves.split():
        move = result.parse_san(token)
        assert token == result.san(move), (result.fen(), token, result.san(move))
        result.push(move)
    return result


def rook_pinned(board):
    return (
        board.piece_at(chess.F7) == chess.Piece(chess.ROOK, chess.BLACK)
        and board.is_pinned(chess.BLACK, chess.F7)
    )


def check_pin():
    start = play(chess.Board(PIN), "Qe2")
    for reply, legal, occupant in [("Nxd4", 44, "n"), ("Qd6", 43, "P"), ("b6", 43, "P")]:
        board = play(start, reply)
        assert board.legal_moves.count() == legal
        assert not rook_pinned(board)
        assert board.is_attacked_by(chess.BLACK, chess.E2) == (reply == "Nxd4")
        pins = [board.san(m) for m in board.legal_moves if rook_pinned(play(board, board.san(m)))]
        assert pins == ["Qc4"], pins
        after = play(board, "Qc4")
        assert chess.D4 in after.attacks(chess.C4)
        assert after.piece_at(chess.D4).symbol() == occupant
        assert not any(m.from_square == chess.F7 for m in after.legal_moves)
        print(f"18...{reply} has {legal} legal White moves. Only 19.Qc4 pins the f7-rook.")
    play(start, "Nxd4 Qc4 Nc6 Qxe4")
    play(start, "Qd6 d5")
    play(start, "b6 Qc4 bxc5 Qxc5")
    play(start, "b6 Rh5")


def check_guard():
    start = play(chess.Board(GUARD), "Qd4")
    for reply, check, evasions in [("g4", "Qxf2+", ["Kxf2"]), ("Ng4", "Qxf2#", [])]:
        position = play(start, f"{reply} Rh1 {check}")
        defenders = set(position.attackers(chess.BLACK, chess.F2))
        assert defenders == ({chess.G4} if reply == "Ng4" else set())
        assert [position.san(m) for m in position.legal_moves] == evasions
        assert position.is_checkmate() == (reply == "Ng4")
        print(f"35...{reply} 36.Rh1 {check} allows " + ("only Kxf2." if evasions else "no legal reply."))
    play(start, "Ng4 Bxh7+ Qxh7 hxg4")


def check_knight():
    start = play(chess.Board(KNIGHT), "c4")
    pawn = play(start, "exd5 cxb3")
    knight = play(start, "Nxd5 cxb3")
    assert not any(pawn.san(m).endswith("#") for m in pawn.legal_moves)
    assert [knight.san(m) for m in knight.legal_moves if knight.san(m).endswith("#")] == ["Nxc7#"]
    assert play(knight, "Nxc7#").is_checkmate()
    play(start, "Nxd5 Qxc6 Nxf6+")
    delayed = play(start, "Nxd5 exd5 exd5 cxb3")
    assert not any(delayed.san(m).endswith("#") for m in delayed.legal_moves)
    print("After 14...c4, only 15.Nxd5 among the two captures makes 15...cxb3 allow 16.Nxc7#.")


def check_queen():
    start = play(chess.Board(CHECK), "Qxf4+")
    mate = play(start, "Kh5 Qh4#")
    check = play(start, "g5 Qh4+")
    assert mate.is_check() and check.is_check()
    assert mate.is_checkmate() and not check.is_checkmate()
    assert {check.san(m) for m in check.legal_moves} == {"Kg6", "Qh5", "gxh4"}
    print("27.Qh4 is mate after 26...Kh5 but only check after 26...g5.")


def check_no_common_move():
    start = play(chess.Board(NO_COMMON), "Nf6")
    quiet = play(start, "b4")
    check = play(start, "Nxf6+")
    assert quiet.legal_moves.count() == 33
    assert {check.san(m) for m in check.legal_moves} == {"Ke7", "Qxf6", "gxf6"}
    assert set(quiet.legal_moves).isdisjoint(check.legal_moves)
    assert quiet.piece_at(chess.F6) == chess.Piece(chess.KNIGHT, chess.BLACK)
    assert set(quiet.attackers(chess.WHITE, chess.E7)) == {chess.D5}
    print("After 7...Nf6, no Black move is legal against both 8.b4 and 8.Nxf6+.")


def estimates(path, nodes):
    import chess.engine

    groups = [
        (PIN, ["", "Qe2", "Qe2 Nxd4", "Qe2 Nxd4 Qc4", "Qe2 Qd6",
               "Qe2 Qd6 Qc4", "Qe2 b6", "Qe2 b6 Qc4", "Qe2 b6 Qc4 bxc5", "Qe2 b6 Rh5"]),
        (GUARD, ["Qd4", "Qd4 g4", "Qd4 g4 Rh1", "Qd4 Ng4", "Qd4 Ng4 Rh1"]),
        (KNIGHT, ["c4", "c4 exd5", "c4 exd5 cxb3", "c4 Nxd5",
                  "c4 Nxd5 cxb3", "c4 Nxd5 exd5", "c4 Nxd5 exd5 exd5",
                  "c4 Nxd5 exd5 exd5 cxb3"]),
    ]
    engine = chess.engine.SimpleEngine.popen_uci(path, timeout=240)
    try:
        engine.configure({"Threads": 1, "Hash": 16})
        print(engine.id["name"], f"at {nodes:,} nodes. Scores are centipawns or mate for White.")
        for fen, lines in groups:
            for line in lines:
                board = play(chess.Board(fen), line)
                engine.configure({"Clear Hash": None})
                result = engine.analyse(chess.Board(board.fen()), chess.engine.Limit(nodes=nodes))
                score = result["score"].white()
                pv = board.variation_san(result["pv"][:6])
                print(f"{line or 'Initial board':<24} {str(score):>7}  {pv}")
    finally:
        engine.quit()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", help="Optional local Stockfish executable")
    parser.add_argument("--nodes", type=int, default=1_048_576)
    options = parser.parse_args()
    check_pin()
    check_guard()
    check_knight()
    check_queen()
    check_no_common_move()
    if options.engine:
        estimates(options.engine, options.nodes)
