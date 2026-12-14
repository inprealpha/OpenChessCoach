"""Optional independent check of archived moves, eligibility and selected turns."""

import json
from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
from pathlib import Path

import chess
from collect import files_to_rows


def position_key(board):
    return " ".join(board.fen(en_passant="legal").split()[:4])


def validate(game, record):
    trial = chess.WHITE if game["side"] == "white" else chess.BLACK
    assert record["band"] == game["band"]
    seen = Counter()
    legal = {}
    move_count = 0
    b = chess.Board()
    scan = True
    for ply, san in enumerate(game["moves"].split(), 1):
        k = position_key(b)
        seen[k] += 1
        if (
            seen[k] >= 5
            or b.is_seventyfive_moves()
            or b.is_insufficient_material()
            or b.is_checkmate()
            or b.is_stalemate()
        ):
            scan = False
        if scan and 9 <= ply <= 160 and b.turn == trial and seen[k] == 1 and not b.is_fifty_moves():
            count = b.legal_moves.count()
            if count >= 2:
                legal[ply] = count
        b.push_san(san)
        move_count += 1
        if str(ply) in record["labels"]:
            y = record["labels"][str(ply)]
            assert b.is_checkmate() == y["givesMate"]
            if (not y["givesMate"]) and (
                b.is_stalemate()
                or b.is_insufficient_material()
                or b.is_fifty_moves()
                or b.is_repetition(3)
            ):
                assert y["played"] == {"cp": 0}
    assert len(legal) == record["roots"]
    assert all(legal[e["ply"]] == e["legal"] for e in record["offers"])
    selected = set(record["picks"].values()) - {None}
    assert selected <= set(legal)
    # Only the shortlist and selected turns survive in the packet. Check
    # compatibility with the seeded index even if all other turns were skipped.
    if record["n"]:
        seed = sha256(("OpenChessCoach-2013-uniform-v1|" + str(record["index"])).encode()).digest()
        pos = int.from_bytes(seed[:4], "big") * record["n"] // 2**32
        ply = record["picks"]["uniform"]
        unfiltered = list(legal).index(ply)
        assert pos <= unfiltered <= pos + len(legal) - record["n"]
    return move_count, len(legal), len(selected)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable assertions")
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("packets", nargs="+", type=Path)
    args = parser.parse_args()
    raw = args.input.read_bytes()
    assert sha256(raw).hexdigest() == "2d0f0e6d625703dca709f0758d907c8d6efa3279cfbc84bcb1feb46271306e72"
    records, _ = files_to_rows(args.packets)
    results = [validate(g, r) for g, r in zip(json.loads(raw)["games"], records, strict=True)]
    print(
        "Checked games, plies, roots and distinct selections",
        len(results),
        *[sum(v) for v in zip(*results, strict=True)],
    )
