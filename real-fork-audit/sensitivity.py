"""Count changes to the warning on a fixed set of weighted opening pairs."""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
import statistics
import chess

from judge import boards, compact, key, summ

BASE = Path(__file__).resolve().parent


def read_scores(base, nodes):
    with (base / f"eval-{nodes}.jsonl").open(encoding="utf-8") as stream:
        rows = [json.loads(line) for line in stream]
    scores = dict(rows)
    assert len(rows) == len(scores) == 169
    return scores



def check_examples(pairs, cache):
    """Obtain the two illustrated pairs from legal moves, without player records."""
    def setup(first, reply):
        board = chess.Board()
        board.push_san(first)
        board.push_san(reply)
        return board
    for first, normal, changed, repeated, capture, expected, sound, warning in (
        ("d4", "Nf6", "d5", "c4", "dxc4", 47, True, False),
        ("e4", "e5", "d5", "Nf3", "dxe4", 8, False, True),
    ):
        left, right = setup(first, normal), setup(first, changed)
        a, b = compact(left), compact(right)
        move = left.push_san(repeated)
        assert right.push_san(repeated) == move
        take = right.parse_san(capture)
        assert right.is_capture(take) and not left.is_legal(take)
        selected = [a, b, move.uci(), take.uci()]
        assert [n for pair, n in pairs if pair == selected] == [expected]
        row = summ(selected, cache)
        assert (row["both_sound"], row["swing"]) == (sound, warning)


def check(base=BASE, budgets=(30000, 150000, 450000)):
    if not __debug__:
        raise RuntimeError("Enable assertions")
    raw = json.loads((base / "mirror-options.json").read_text())
    pairs = [(p, w["seen_strict"]) for p, w in raw]
    assert len(pairs) == 57 and sum(n for _, n in pairs) == 154
    lookup = {key(f):f for p, _ in pairs for f in boards(p)}
    assert len(lookup) == 169
    start = chess.Board()
    start.push_san("d4")
    start.push_san("d5")
    dominant = [compact(start), "c2c4", "d5c4"]
    reports = []
    flags = []
    for nodes in budgets:
        cache = read_scores(base, nodes)
        assert set(cache) == set(lookup)
        check_examples(pairs, cache)
        for digest, score in cache.items():
            b = chess.Board(lookup[digest] + " 0 1")
            assert b.is_valid()
            if score["move"] == "-":
                assert b.is_stalemate() or b.is_checkmate()
            else:
                assert b.is_legal(chess.Move.from_uci(score["move"]))
        weighted, excluded, unweighted = Counter(), Counter(), Counter()
        verdicts = []
        for p, n in pairs:
            row = summ(p, cache)
            verdicts.append(row["swing"])
            for label, value in row.items():
                weighted[label] += n * int(value)
                unweighted[label] += int(value)
                if p[1:] != dominant:
                    excluded[label] += n * int(value)
        flags.append(verdicts)
        expected = json.loads((base / f"mirror-seen_strict-0-{nodes}.json").read_text())
        depth = statistics.median(s["depth"] for s in cache.values() if s["depth"])
        assert expected["median_depth"] == depth
        assert expected["nodes"] == nodes and expected["positions"] == 169
        assert weighted == expected["metrics"]["seen_strict"]
        assert (weighted["total"], excluded["total"], unweighted["total"]) == (154, 81, 57)

        def matching(previous, current):
            return sum(n for (_, n), before, after in zip(pairs, flags[0], verdicts, strict=True)
                       if before == previous and after == current)
        result = {
            "nodes": nodes,
            "median depth": depth,
            "sound on both": weighted["both_sound"],
            "strict": weighted["swing"],
            "strict without queen gambit": excluded["swing"],
            "strict equal pairs": unweighted["swing"],
            "retained": matching(True, True),
            "lost": matching(True, False),
            "gained": matching(False, True),
        }
        assert result["retained"] + result["gained"] == result["strict"]
        assert result["retained"] + result["lost"] == 26
        reports.append(result)
    all_budgets = sum(n for (_, n), votes in zip(pairs, zip(*flags, strict=True), strict=True) if all(votes))
    any_budget = sum(n for (_, n), votes in zip(pairs, zip(*flags, strict=True), strict=True) if any(votes))
    return reports, all_budgets, any_budget


def main():
    reports, always, ever = check()
    for row in reports:
        print(json.dumps(row))
    print("Strict at every budget", always, "and at any budget", ever)


if __name__ == "__main__":
    main()
