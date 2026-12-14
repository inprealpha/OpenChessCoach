"""Optional exact chess audit. Requires chess==1.11.2. No engine or network."""
from fractions import Fraction
import chess
from examples import packet, other


def after(board, uci):
    b = board.copy(stack=False)
    b.push_uci(uci)
    return b


def checkmates(board):
    return {m.uci() for m in board.legal_moves if after(board, m.uci()).is_checkmate()}


def verify(p, played):
    a, c = [chess.Board(p[r]["position"]) for r in "AC"]
    assert a.is_valid() and c.is_valid() and after(a, played).fen() == c.fen()
    legal = {k: {m.uci() for m in b.legal_moves} for k, b in (("A",a),("C",c))}
    positives = {"A": {m for m in legal["A"] if not checkmates(after(a,m))},
                 "C": checkmates(c)}
    for k in "AC":
        assert set(p[k]["yes"]) <= positives[k]
        assert set(p[k]["no"]) <= (legal[k] - positives[k])
    # Cartesian product of every legal pair. No sampled players or priors.
    pairs = [(x,y) for x in legal["A"] for y in legal["C"]]
    ac = sum(x in positives["A"] and y not in positives["C"] for x,y in pairs)
    ca = sum(x not in positives["A"] and y in positives["C"] for x,y in pairs)
    # The sparse example packet intentionally grades fewer actions.
    sparse_ac = sum(x in p["A"]["yes"] and y in p["C"]["no"] for x,y in pairs)
    sparse_ca = sum(x in p["A"]["no"] and y in p["C"]["yes"] for x,y in pairs)
    return dict(role_counts=tuple((len(positives[r]), len(legal[r])) for r in "AC"),
                legal_pairs=len(pairs), A_only=ac, C_only=ca,
                ratio=float(Fraction(ac,ca)), sparse_A_only=sparse_ac, sparse_C_only=sparse_ca)


def examples():
    root = chess.Board()
    for move in ("e4","e5","Bc4","Nc6","Qh5"):
        root.push_san(move)
    assert root.fen() == packet["A"]["position"]
    main = verify(packet, "g8f6")
    second = verify(other, "a8a2")
    assert main["role_counts"] == ((8,28), (1,43))
    assert second["role_counts"] == ((13,20), (1,20))
    # A locally successful defense can lose the queen without recapture.
    qg5 = after(root,"d8g5")
    assert not checkmates(qg5) and qg5.san(chess.Move.from_uci("h5g5")) == "Qxg5"
    taken = after(qg5,"h5g5")
    assert not any(m.to_square == chess.G5 for m in taken.legal_moves)
    # The main decoy checks but leaves exactly one escape.
    b = after(after(root,"g8f6"), "c4f7")
    assert b.is_check() and {m.uci() for m in b.legal_moves} == {"e8e7"}
    # Same named reply on two near duplicates does not mate. These are
    # falsification controls, never fresh transfer probes.
    no_bishop = chess.Board()
    for san in ("e4","e5","Bd3","Nc6","Qh5","Nf6"):
        no_bishop.push_san(san)
    assert not checkmates(no_bishop) and after(no_bishop,"h5f7").is_legal(chess.Move.from_uci("e8f7"))
    escape = chess.Board("6k1/5pp1/7p/8/8/8/r4PPP/4R1K1 w - - 1 2")
    assert escape.is_valid() and not checkmates(escape)
    assert after(escape,"e1e8").is_legal(chess.Move.from_uci("g8h7"))
    return main, second


def reversal():
    # Deliberately selected witness. Both branches start on the same board.
    root = chess.Board("1k6/6QR/8/4p3/8/p7/4r3/6K1 b - - 0 1")
    results = []
    for uci in ("e2d2", "b8a8"):
        b = after(root, uci)
        p = {k: dict(position=board.fen(), yes=[], no=[]) for k,board in (("A",root),("C",b))}
        row = verify(p, uci)
        results.append((row["role_counts"],row["A_only"],row["C_only"]))
    assert results == [(((2,14),(1,26)),50,12), (((2,14),(6,26)),40,72)]
    return results


def recognition_control():
    # Two choices each, neither of them the historical move or reply.
    a = chess.Board(packet["A"]["position"])
    c = chess.Board(packet["C"]["position"])
    A = ["g7g6", "f8c5"]
    C = ["h5f7", "c4f7"]
    assert "g8f6" not in A and "h5h3" not in C
    assert [not checkmates(after(a,m)) for m in A] == [True,False]
    assert [after(c,m).is_checkmate() for m in C] == [True,False]
    # Only measures recognition among supplied choices. Knowing the played
    # move would leak an answer if it were the negative candidate.
    pairs = [(x,y) for x in A for y in C]
    return sum(x==A[0] and y==C[1] for x,y in pairs), sum(x==A[1] and y==C[0] for x,y in pairs)


if __name__ == "__main__":
    for name, row in zip(("Opening","Rook"), examples()):
        print(name,row)
    print("Selected reversal", reversal())
    print("Recognition control among four pairs", recognition_control())
