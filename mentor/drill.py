"""Offline CLI for a post-game contrast exercise. Accepts SAN or UCI moves."""
from __future__ import annotations
import argparse
import json
import os
from pathlib import Path
import random
import shutil
import chess
import chess.engine
from generator import make_query

BANK = Path(__file__).with_name("examples.json")


def move(board, text):
    text = text.strip()
    try:
        m = board.parse_san(text)
    except ValueError:
        m = board.parse_uci(text.lower())
    if not m or m not in board.legal_moves:
        raise ValueError("That move is not legal in this position.")
    return m


def child(board, text):
    result = board.copy(stack=False)
    result.push(move(board, text))
    return result


def setup(card):
    p = chess.Board(card["fen"])
    if not p.is_valid():
        raise ValueError("Invalid initial position.")
    good, bad = child(p, card["keep"]), child(p, card["stop"])
    assert good.fen() != bad.fen()
    assert move(good, card["plan"]) == move(bad, card["plan"])
    child(child(bad, card["plan"]), card["punish"])
    child(bad, card["repair"])
    if card.get("contrast"):
        child(child(good, card["contrast"]), card["response"])
    for first, reply in card.get("alternatives", []):
        child(child(child(p, first), card["plan"]), reply)
    if card.get("game_reply"):
        child(child(good if card["real"] == "keep" else bad, card["plan"]), card["game_reply"])
    return p, good, bad


def display(b, player):
    ranks = range(7, -1, -1) if player else range(8)
    files = range(8) if player else range(7, -1, -1)
    for rank in ranks:
        row = [b.piece_at(chess.square(f, rank)) for f in files]
        print(rank+1, " ", " ".join(p.symbol() if p else "." for p in row))
    print("    " + " ".join(chess.FILE_NAMES[f] for f in files))


def line(board, *moves):
    return board.variation_san([step for step in decode(board, moves)])


def decode(board, moves):
    b = board.copy(stack=False)
    for text in moves:
        m = move(b, text)
        yield m
        b.push(m)


def explain(c):
    p, _, _ = setup(c)
    print("\nKeep    ", line(p, c["keep"], c["plan"]))
    print("Cancel  ", line(p, c["stop"], c["plan"], c["punish"]))
    print("Repair  ", line(p, c["stop"], c["repair"]))
    if c.get("contrast"):
        print("Reverse ", line(p, c["keep"], c["contrast"], c["response"]))
    played = [c[c["real"]], c["plan"]]
    if c.get("game_reply"):
        played.append(c["game_reply"])
    print("Game    ", line(p, *played))
    if c["real"] == "stop" and c.get("game_reply") and c["game_reply"] != c["punish"]:
        print("Your opponent chose a different reply. The punishment above was available.")
    print(c["reason"])
    print("\nNext time, ask yourself “" + c["cue"] + "”")


def check_new(p, q, planned, r, c, engine):
    if not engine or not shutil.which(engine):
        return None, "That line is legal. A local engine is needed to assess it."
    a = child(p, q)
    d = child(a, planned)
    with chess.engine.SimpleEngine.popen_uci(engine) as sf:
        sf.configure({"Threads": 1, "Hash": 16})
        search = make_query(sf)
        n = 150000
        root = search(p, n)[0]
        alt = search(p, n, move(p, q).uci())[0]
        best = search(a, n)[0]
        reply = search(d, n, move(d, r).uci())[0]
        m = (135 - root + alt, 180 + best, 90 + reply, best + reply - 170)
        if (m[0] >= 0) != (root + best <= 135):
            return None, "The two analyses disagree about the first move. Leave this unscored."
        if m[0] < 0:
            return False, "The first move gives up too much with accurate play."
        if m[1] < 0:
            return False, "The position is already difficult before the proposed move."
        if min(m) < 0:
            return False, "This reply does not clearly punish the plan in the engine check."
        return True, "Your alternative also works."


def grade(p, q, plan, r, c, engine):
    if [q, r] in [[c["stop"], c["punish"]], *c.get("alternatives", [])]:
        return True, "You found a way to spoil the plan."
    if q == c["keep"]:
        return False, "The planned move is playable after that move."
    return check_new(p, q, plan, r, c, engine)


def challenge(c, rng, engine):
    p, good, _ = setup(c)
    side = "White" if good.turn else "Black"
    print(f"Your idea as {side} is {c['plan']}. The opponent moves first.")
    display(p, good.turn)
    print("Find a reasonable move for them that leaves your plan legal but makes it a mistake.")
    text = input("Their move, or ? for two choices  ").strip()
    if text == "?":
        options = [c["stop"], c["keep"]]
        rng.shuffle(options)
        text = input(" or ".join(options) + "?  ")
    q = p.san(move(p, text))
    a = child(p, q)
    intended = move(good, c["plan"])
    if intended not in a.legal_moves:
        print("That makes the plan illegal. Try a move that leaves it available.")
        return
    plan = a.san(intended)
    d = child(a, plan)
    display(d, good.turn)
    r = d.san(move(d, input(f"After {plan}, show their reply  ")))
    accepted, note = grade(p, q, plan, r, c, engine)
    print(note)
    if accepted and q != c["stop"]:
        print("Your line", line(p, q, plan, r))
    explain(c)


def pair(c, rng, single, engine):
    p, good, bad = setup(c)
    options = ["keep", "stop"]
    rng.shuffle(options)
    if single:
        k = options[0]
        board = good if k == "keep" else bad
        display(board, good.turn)
        print("They played", line(p, c[k]) + ".")
        answer = input(f"Keep {c['plan']} or cancel it? [k/c]  ").strip().lower()
        if answer not in ("k", "c"):
            raise ValueError("Enter k or c.")
        correct = (answer == "k") == (k == "keep")
        show_reply = correct and k == "stop"
    else:
        display(p, good.turn)
        for label, k in zip(("A", "B"), options):
            print(label, line(p, c[k]))
        if c.get("contrast"):
            print("Your two ideas are", c["plan"], "and", c["contrast"] + ".")
        answer = input(f"Keep {c['plan']} after which move? [a/b]  ").strip().lower()
        if answer not in ("a", "b"):
            raise ValueError("Enter a or b.")
        correct = options["ab".index(answer)] == "keep"
        show_reply = correct
    if correct:
        print("Right decision.")
    else:
        print("Look again at what the last move changed.")
    if show_reply:
        d = child(bad, c["plan"])
        display(d, good.turn)
        r = d.san(move(d, input("Show the punishment on the dangerous board  ")))
        print(grade(p, c["stop"], c["plan"], r, c, engine)[1])
        if c.get("dualproof") and not single:
            d = child(good, c["contrast"])
            display(d, good.turn)
            r = d.san(move(d, input(f"Show why {c['contrast']} fails on the other board  ")))
            if r == c["response"]:
                print("That works too.")
            else:
                print(check_new(p, c["keep"], c["contrast"], r, c, engine)[1])
    explain(c)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("mode", choices=["challenge", "pair", "probe", "show", "test"])
    ap.add_argument("name", nargs="?")
    ap.add_argument("--bank", type=Path, default=BANK)
    ap.add_argument("--engine", default=os.getenv("STOCKFISH", "stockfish"))
    ap.add_argument("--seed", type=int)
    args = ap.parse_args()
    cards = json.loads(args.bank.read_text())
    if not cards:
        raise SystemExit("No verified exercise in this game.")
    rng = random.Random(args.seed)
    if args.mode == "test":
        for c in cards.values():
            setup(c)
        print("Verified legal continuations for", len(cards), "examples.")
    else:
        name = args.name or rng.choice(list(cards))
        if name not in cards:
            ap.error("Choose from " + ", ".join(cards))
        c = cards[name]
        try:
            if args.mode == "show":
                explain(c)
            elif args.mode == "challenge":
                challenge(c, rng, args.engine)
            else:
                pair(c, rng, args.mode == "probe", args.engine)
        except (ValueError, EOFError) as e:
            raise SystemExit(str(e)) from None
