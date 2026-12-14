"""Verify the 72 selected trees in Stockfish, independently of the Python rules library."""
from __future__ import annotations

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess

DIGEST = "28c4006d3afee305a8f9836949fa8b266dc6c3140fd3ff711c349dcf2f2fa98a"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def batch(engine, positions):
    """Use Stockfish's board display and complete one-ply legal move list."""
    commands = ["uci", "setoption name Threads value 1", "setoption name Hash value 16"]
    for position in positions:
        commands.extend(["position " + position, "d", "go perft 1", "isready"])
    commands.append("quit")
    result = subprocess.run([engine], input="\n".join(commands) + "\n", text=True,
                            capture_output=True, check=True, timeout=180)
    parts = result.stdout.split("readyok")
    require("id name Stockfish " in parts[0], "Use a native Stockfish executable")
    require(len(parts) == len(positions) + 1, "unexpected number of Stockfish responses")
    evidence = {}
    for command, answer in zip(positions, parts[:-1], strict=True):
        fen = re.search(r"^Fen: (.+)$", answer, re.MULTILINE)
        check = re.search(r"^Checkers:(.*)$", answer, re.MULTILINE)
        count = re.search(r"^Nodes searched: (\d+)$", answer, re.MULTILINE)
        require(fen and check and count, "unrecognized Stockfish output")
        legal = set(re.findall(r"^([a-h][1-8][a-h][1-8][qrbn]?): 1$", answer, re.MULTILINE))
        require(len(legal) == int(count[1]), "missing moves from perft")
        evidence[command] = (fen[1], check[1].split(), legal)
    return evidence


def position(root,tokens):
    return "fen " + root["setupFen"] + (" moves " + " ".join(tokens) if tokens else "")


def remove_blocker(fen, square):
    """Remove one occupied square on a temporary copy of the reported board."""
    placement, state = fen.split(" ", 1)
    ranks = placement.split("/")
    r, f = 8 - int(square[1]), ord(square[0]) - ord("a")
    row = list(re.sub(r"\d", lambda m: "." * int(m[0]), ranks[r]))
    require(len(row) == 8 and row[f] != ".", "empty blocker square")
    row[f] = "."
    ranks[r] = re.sub(r"\.+", lambda m: str(len(m[0])), "".join(row))
    return "fen " + "/".join(ranks) + " " + state


def verify(engine):
    raw = Path(__file__).with_name("bank.json").read_bytes()
    require(sha256(raw).hexdigest() == DIGEST, "unexpected bank")
    roots = json.loads(raw)["roots"]
    histories = set()
    branches = {}
    for root in roots:
        moves = root["history"]
        histories.update(position(root,moves[:n]) for n in range(len(moves) + 1))
        for branch in root["recaptures"]:
            branches[position(root,moves + [branch["move"]])] = (root, branch)
        if "rescue" in root:
            branches[position(root,moves + [root["rescue"]])] = (root, None)
    evidence = batch(engine, sorted(histories | branches.keys()))
    for root in roots:
        moves = root["history"]
        for index, move in enumerate(moves):
            require(move in evidence[position(root,moves[:index])][2], "illegal history move")
        _, checks, legal = evidence[position(root,moves)]
        captures = {m for m in legal if m[2:4] == moves[-1][2:4]}
        require(not checks and captures == {r["move"] for r in root["recaptures"]},
                "unexpected recaptures")
        if "rescue" in root:
            require(root["rescue"] in legal - captures, "illegal alternative")

    next_positions = []
    cleared = {}
    for key, (root, branch) in branches.items():
        fen, _, legal = evidence[key]
        next_positions.extend(key + " " + m for m in legal)
        if branch and branch["result"] == "blocked":
            require(root["threat"] not in legal, "claimed blockage is missing")
            probe = remove_blocker(fen, branch["blocker"])
            cleared[probe] = root["threat"]
            next_positions.extend([probe, probe + " moves " + root["threat"]])
    children = batch(engine, next_positions)
    for probe, move in cleared.items():
        require(move in children[probe][2], "removing blocker did not permit move")
        require(children[probe + " moves " + move][1] == [move[2:4]], "direct check missing")

    outcomes = Counter()
    inspected = 0
    for key, (root, branch) in branches.items():
        _, checks, legal = evidence[key]
        require(legal, "unexpected terminal position")
        if branch:
            require(not checks, "recapture itself gives check")
        mates = set()
        for move in legal:
            _, checking, answers = children[key + " " + move]
            inspected += 1
            if checking and not answers:
                mates.add(move)
        if not branch:
            require(not mates, "alternative allows immediate mate")
            outcomes["alternative"] += 1
            continue
        threat = root["threat"]
        result = branch["result"]
        outcomes[result] += 1
        require(mates == ({threat} if result == "mate" else set()), "wrong mating set")
        if result != "blocked":
            require(threat in legal, "missing attack")
            _, checking, answers = children[key + " " + threat]
            require(checking == [threat[2:4]], "expected a direct single check")
            if result == "defended":
                require(answers == {branch["defense"]}, "defense is not unique")
    require(outcomes == {"mate": 60, "blocked": 36, "defended": 48, "alternative": 6},
            "unexpected verdict counts")
    print(f"Verified {sum(len(r['history']) for r in roots):,} setup captures,"
          f" {len(branches)} branches and {inspected:,} opponent replies.")
    print(dict(outcomes))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("engine", help="Stockfish 17.1 executable")
    verify(cli.parse_args().engine)
