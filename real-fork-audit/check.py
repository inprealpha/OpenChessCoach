"""Check the rejected opening warning from saved counts, patterns and scores."""
from collections import Counter
import json
from pathlib import Path
import statistics

import chess
from judge import boards, compact, key, summ

ROOT = Path(__file__).resolve().parent


def read(name):
    return json.loads((ROOT / name).read_text())


def main():
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    totals = read("mirror.json")
    assert [totals["flow"][k] for k in ("eligible_rows", "unique_games", "accounts", "at_least_2")] == [
        20058, 18917, 15538, 3963
    ]
    for width, expected in [
        (5, [1064, 198, 32, 11, 1]),
        (10, [660, 351, 75, 37, 1]),
        (20, [382, 331, 113, 66, 2]),
        (30, [241, 230, 108, 62, 1]),
    ]:
        row = totals["fixed"][str(width)]
        assert [row[k] for k in ("accounts", "take", "seen_clear_cause", "seen_strict",
                                 "seen_strict_piece")] == expected
        assert totals["flow"]["at_least_" + str(width)] == expected[0]
    choices = [(p, w["seen_strict"]) for p, w in read("mirror-options.json") if w.get("seen_strict")]
    scores = [json.loads(s) for s in (ROOT / "eval-30000.jsonl").read_text().splitlines()]
    cache = dict(scores)
    assert len(cache) == len(scores) == 169
    assert {key(fen) for p, _ in choices for fen in boards(p)} == set(cache)
    assert statistics.median(s["depth"] for s in cache.values() if s["depth"] > 0) == 13
    counts, by_pair, other = Counter(), Counter(), Counter()
    groups = Counter()
    gambit = chess.Board()
    gambit.push_san("d4")
    gambit.push_san("d5")
    central = (compact(gambit), "c2c4", "d5c4")
    nonpawn = 0
    for p, n in choices:
        assert type(n) is int and n > 0
        white, changed, move, reply = p
        a, b = (chess.Board(f + " 0 1") for f in (white, changed))
        assert a.is_valid() and b.is_valid() and a.turn == b.turn
        assert a.san(a.parse_uci(move)) == b.san(b.parse_uci(move))
        a.push_uci(move)
        b.push_uci(move)
        capture = b.parse_uci(reply)
        target = capture.to_square
        assert b.is_capture(capture) and not b.is_en_passant(capture)
        assert b.piece_at(target) == a.piece_at(target)
        assert not any(m.to_square == target for m in a.legal_moves)
        nonpawn += n * (b.piece_type_at(target) != chess.PAWN)
        metrics = summ(p, cache)
        by_pair.update({k: int(v) for k, v in metrics.items()})
        weighted = {k: n * int(v) for k, v in metrics.items()}
        counts.update(weighted)
        g = (changed, move, reply)
        groups[g] += n
        if g != central:
            other.update(weighted)
    assert nonpawn == 3 and len(groups) == 33 and groups.most_common(1) == [(central, 73)]
    assert len(choices) == len({tuple(p) for p, _ in choices}) == 57
    assert counts == read("mirror-seen_strict-0-30000.json")["metrics"]["seen_strict"]
    assert totals["available"]["2"]["seen_strict"] == counts["total"] == 154
    saved = read("verified.json")
    for name, v in {"accounts": counts["total"], "patterns": len(choices), "positions": len(cache),
                    "soundBoth": counts["both_sound"], "swing": counts["swing"],
                    "changedBad": counts["repeat_bad"], "followSound": counts["follow_sound"],
                    "nonPawn": nonpawn, "replyGroups": len(groups), "mostCommonReplyCount": groups[central]}.items():
        assert v == saved[name], name
    for name, result, expected in [
        ("All selected accounts", counts, (154, 103, 26)),
        ("Excluding the Queen's Gambit offer", other, (81, 30, 26)),
        ("Equal weight for distinct pairs", by_pair, (57, 23, 15)),
    ]:
        assert (result["total"], result["both_sound"], result["swing"]) == expected
        print(name, expected[0], "sound on both", expected[1], "warnings", expected[2])
    print("Matched 57 legal pairs, 33 changed-board groups and 169 stored position scores.")


if __name__ == "__main__":
    main()
