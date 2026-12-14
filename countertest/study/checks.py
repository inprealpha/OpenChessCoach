"""All eight discovered checks and the reversed move order in the rook trial."""

from trial import *


def verify():
    x = samples()[0]
    p = chess.Board(x["fen"])
    c = push(push(p, "c6e6"), "a4c2")
    e = engine()
    try:
        checks = {}
        for m in sorted(c.legal_moves, key=lambda t: t.uci()):
            if c.gives_check(m):
                checks[c.san(m)] = analyze(e, c, m.uci(), 350000)
        assert len(checks) == 8
        bad = push(push(p, "e4c3"), "a4c2")
        tempting = {}
        for s in ["c6e6", "c3d1"]:
            tempting[bad.san(M(s))] = analyze(e, bad, s, 350000)
        save("checks.json", dict(checks=checks, reversed=tempting))
        print("all checks", [(k, v["cp"]) for k, v in checks.items()])
        print("reversed", tempting)
    finally:
        e.quit()


if __name__ == "__main__":
    verify()
