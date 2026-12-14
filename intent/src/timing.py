"""Check the value of the teaching move separately from its legal effect."""
import argparse
import json

from ask import position
from bench import read
from plan import Engine
from report import table
from verify import trace


KEY = "case-0132"
PREFIX = "d4 d5 Nc3 c6 Bf4 Nd7 e4 dxe4 Nxe4"
PROBES = {
    "Nf3 Nf6": ["Nd6+"],
    "Qe2 Nf6": ["Nd6+"],
    "Qe2 Nh6": ["Nd6+", "Bxh6"],
    "Qe2 Be6": ["Nd6+"],
}


def board(path):
    return position(PREFIX + " Nb6 " + path)


def measure(engine, nodes):
    for path, candidates in PROBES.items():
        b = board(path)
        scores = {"free": engine.search(b, nodes, pvlen=8)[0]}
        for san in candidates:
            scores[san] = engine.search(b, nodes, [b.parse_san(san)], pvlen=8)[0]
        yield {"nodes": nodes, "path": path, "scores": scores}


def verify(rows, show=False):
    case = table("cases.jsonl")[KEY]
    assert case["history"] == " ".join(m.uci() for m in position(PREFIX).move_stack)
    assert len(rows) == 2*len(PROBES)
    count = 0
    for row in rows:
        path = row["path"]
        b = board(path)
        assert set(row["scores"]) == {"free", *PROBES[path]}
        for name, rec in row["scores"].items():
            allowed = None if name == "free" else [b.parse_san(name)]
            count += trace(b, rec, allowed)
            if show:
                san = b.variation_san([m for m in parse_line(b, rec[1])])
                print(row["nodes"], path, name, rec[0], "White cp", san)
    return count


def parse_line(b, line):
    b = b.copy()
    for uci in line.split():
        yield b.push_uci(uci)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", action="store_true")
    args = parser.parse_args()
    if args.run:
        engine = Engine()
        try:
            with open("timing.jsonl", "w") as f:
                for n in (65536, 262144):
                    for row in measure(engine, n):
                        print(json.dumps(row, separators=(",", ":")), file=f, flush=True)
        finally:
            engine.close()
    verify(read("timing.jsonl"), show=True)
