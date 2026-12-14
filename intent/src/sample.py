"""Select no more than one timing question per public game without future moves."""
import collections, json, sys
from dataclasses import asdict

import chess
from plan import digest, propose, quiet


def opportunities(game, stats=None):
    if stats is None:
        stats=collections.Counter()
    b = chess.Board()
    for turn in game["moves"][:90]:
        assert turn["ply"] == b.ply()+1
        a = b.parse_uci(turn["uci"])
        if turn["side"] == game["side"] and turn["ply"] >= 9:
            stats["actor turns"] += 1
        if (turn["side"] == game["side"] and turn["ply"] >= 9 and not b.is_check()
            and not b.is_repetition(2) and turn.get("candidates") and quiet(b, a)):
            stats["eligible quiet move"] += 1
            v = turn["candidates"][0]["score"].get("cp")
            actual = turn["playedScore"].get("cp")
            if v is not None and actual is not None and abs(v) <= 150 and v-actual <= 60:
                stats["credible quiet move"] += 1
                has_other = False
                for other in turn["candidates"][:5]:
                    score = other["score"].get("cp")
                    if score is None or v-score > 40:
                        continue
                    m = b.parse_uci(other["uci"])
                    if not has_other and m!=a and quiet(b,m):
                        stats["credible quiet alternative"] += 1
                        has_other=True
                    g = propose(b,m)
                    if g and a != m and not g.holds(b,a):
                        yield (digest("timing-position-v1", game["id"], turn["ply"]),
                               b.epd(), {"key": digest("timing-case-v1", game["id"])[:16],
                                        "history": " ".join(x.uci() for x in b.move_stack),
                                        "played": a.uci(), "now": m.uci(), "goal": asdict(g),
                                        "grade_cp": [actual, score]})
                        break
        b.push(a)


def sample(path):
    seen = set()
    stats = collections.Counter()
    cases = []
    for row in open(path):
        game = json.loads(row)
        stats["games"] += 1
        opts = sorted(opportunities(game,stats))
        stats["eligible turns"] += len(opts)
        if not opts:
            stats["no eligible turns"] += 1
            continue
        for _, root, case in opts:
            if root in seen:
                stats["repeated root skipped"] += 1
                continue
            seen.add(root)
            cases.append(case)
            break
        else:
            stats["only repeated roots"] += 1
    stats["cases"] += len(cases)
    print(dict(stats), file=sys.stderr)
    print(collections.Counter(c["goal"]["kind"] for c in cases), file=sys.stderr)
    return cases


if __name__ == "__main__":
    for case in sample(sys.argv[1]):
        print(json.dumps(case, separators=(",",":")))
