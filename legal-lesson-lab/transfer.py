"""Try a different real position before revealing the matching lesson."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import chess

from certify import DEPTHS, depth_read
from coach import (
    BASE,
    ask_move,
    board_text,
    grade,
    move_line,
    read_studies,
    role,
    sq,
    verify,
)
from engine import Engine
from exact import legal_uci, slow_mates
from retrieval import library, proofs
from siblings import FLOOR, GAP

PACK = BASE / "examples" / "transfer.json"


def situation(item):
    b = chess.Board(item["origin"])
    if not b.is_valid():
        raise ValueError("Invalid starting board")
    b.push(legal_uci(b, item["prior"]))
    b.push(legal_uci(b, item["reply"]))
    return b


def verify_example(item, study):
    b = situation(item)
    q = legal_uci(b, item["capture"])
    witness = next(
        (
            w
            for w, c, step, g in proofs(b, q)
            if c.uci() == item["mate"] and step.uci() == item["apparent"] and sq(g) == item["guard"]
        ),
        None,
    )
    if not witness or witness.key(3) != study.key(3):
        raise ValueError("There is no shared chess question")
    d = legal_uci(b, item["defense"])
    view = b.copy()
    view.push(d)
    if slow_mates(view):
        raise ValueError("Unsafe proposed defense")
    if [x["depth"] for x in item["checks"]] != [15, 12]:
        raise ValueError("Missing the second depth")
    for r in item["checks"]:
        rec = r["defense"]
        if rec["move"] != d.uci() or rec["cp"] < FLOOR or r["best"]["cp"] - rec["cp"] > GAP:
            raise ValueError("The defense missed the margin")
        move_line(b, rec["line"])
    return b


def certify_game(item, engine):
    b = situation(item)
    reports = []
    candidate = None
    for depth in reversed(DEPTHS):
        top = depth_read(engine, b, depth)
        if candidate is None:
            candidate = legal_uci(b, top.move)
        chosen = top if top.move == candidate.uci() else depth_read(engine, b, depth, candidate)
        if top.cp is None or chosen.cp is None or chosen.cp < FLOOR or top.cp - chosen.cp > GAP:
            raise ValueError("Original defense not robust enough")
        reports.append(dict(depth=depth, best=top.public(), defense=chosen.public()))
    return dict(**item, defense=candidate.uci(), engine=engine.name, checks=reports)


def make_bank(records, engine):
    bank, _ = library()
    prepared = {}
    for k, item in records.items():
        try:
            result = certify_game(item, engine)
            verify_example(result, bank[k])
            prepared[k] = result
        except ValueError as ex:
            print(f"Study {k} withheld. {ex}")
    return prepared


def feedback(item, b, anchor):
    view = b.copy()
    m = legal_uci(view, item["capture"])
    name = view.san(m)
    view.push(m)
    mate = legal_uci(view, item["mate"])
    title = view.san(mate)
    view.push(mate)
    guard = role(view, chess.parse_square(item["guard"]))
    target = sq(chess.Move.from_uci(item["apparent"]).to_square)
    solution = b.san(legal_uci(b, item["defense"]))
    return "\n".join(
        (
            f"In the game, {name} allowed {title}.",
            f"The {guard} covers {target}.",
            f"One defense here is {solution}, checked at depths 12 and 15.",
            "",
            f"In study {anchor.data['id']}, the {role(anchor.bad, anchor.guard)} covered {anchor.target}.",
            "Find the king’s answer before committing to the capture.",
        )
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=("prepare", "play", "show", "verify"))
    p.add_argument("study", nargs="?", default="01")
    p.add_argument("--engine")
    p.add_argument("--evidence", default=BASE / "results" / "retrieval.json")
    p.add_argument("--file", default=PACK, type=Path)
    args = p.parse_args()
    if args.mode == "prepare":
        records = json.loads(Path(args.evidence).read_text())["representatives"]
        with Engine(args.engine) as engine:
            result = make_bank(records, engine)
        args.file.write_text(json.dumps(result, indent=2) + "\n")
        print(f"Prepared {len(result)} transfer cases.")
        return
    bank, _ = library()
    cases = json.loads(args.file.read_text())
    if args.mode == "verify":
        for k, item in cases.items():
            verify_example(item, bank[k])
            print(f"Study {k} has a verified second game.")
        return
    if args.study not in cases:
        p.error("Choose one of " + ", ".join(cases))
    item = cases[args.study]
    b = verify_example(item, bank[args.study])
    anchor = verify(read_studies()[args.study])
    print("White to play" if b.turn else "Black to play")
    print(move_line(chess.Board(item["origin"]), [item["prior"], item["reply"]]))
    print(board_text(b))
    if args.mode == "play":
        move = ask_move(b)
        if move:
            print(grade(b, move))
    print(feedback(item, b, anchor))


if __name__ == "__main__":
    main()
