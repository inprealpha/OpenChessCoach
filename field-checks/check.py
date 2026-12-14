"""Run the supplemental evidence checks without archives, a provider or an engine."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

import chess
import chess.pgn

from boards import BASE, knight, load, openings, personal, require
from patterns import verify as pattern_replay
from puzzles import verify as puzzle_replay


def run(folder, *args):
    cmd = (sys.executable, "-B", *args) if args[0] != "node" else args
    env = dict(os.environ, PYTHONUTF8="1", OPENBLAS_NUM_THREADS="1")
    env.pop("PYTHONOPTIMIZE", None)
    result = subprocess.run(cmd, cwd=folder, stdin=subprocess.DEVNULL, text=True,
                            encoding="utf-8", capture_output=True, env=env)
    if result.returncode:
        raise RuntimeError(f"Failed in {folder.name} on {' '.join(args)}\n"
                           + result.stdout + result.stderr)
    return result.stdout


def worksheets(folder):
    for name in ("freeze", "responses", "baseline"):
        lines = (folder / f"{name}.sha256").read_text().splitlines()
        for line in lines:
            digest, file = line.split()
            require(sha256((folder / file).read_bytes()).hexdigest() == digest, file)
    run(folder, "node", "grading/self-test.mjs")
    run(folder, "node", "grading/lexical.mjs")
    results = []
    for name, key in [("response-a", "a"), ("response-b", "b"), ("lexical", "lexical")]:
        result = json.loads(run(folder, "node", "grading/score.mjs", f"grading/{name}.json"))
        require(result == load("personal-protocol", f"grading/{key}-score.json"), name)
        require(result["validFormat"], name)
        results.append(result["exact"])
    require(results == [18, 18, 14], "worksheet totals")
    print("Worksheet   8 digests, scorer self-tests, 18/18 and 18/18, keyword baseline 14/18")


def library(folder):
    run(folder, "-m", "unittest", "-q", "test_coach")
    run(folder, "coach.py", "verify")
    run(folder, "transfer.py", "verify")
    run(folder, "demo.py")
    ledger = load("legal-lesson-lab", "results/memory.json")["events"]
    require(sum(ledger["subsequent_" + k] for k in ("defended", "other", "matched")) ==
            ledger["subsequent_observation"] <= ledger["ever_offer"], "subsequent decisions")
    data = load("legal-lesson-lab", "results/overlap.json")
    roles = load("legal-lesson-lab", "results/retrieval.json")
    deep = load("legal-lesson-lab", "results/feb_intervals.json")
    require(data["playable"] == roles["counts"]["playable"] == 58, "screen")
    require(data["bank_first"] == roles["counts"]["same_checker_and_guard"] == 35,
            "bank match")
    for mode, result in data["policies"].items():
        require(result["combined"] + result["neither"] == data["playable"], mode)
        require(result["combined"] == data["bank_first"] + result["only_new"], mode)
        require(result["exact_new"] == result["only_new"] + result["bank_and_new"], mode)
        require(result["only_bank"] + result["bank_and_new"] == data["bank_first"], mode)
        require(result["exact_new"] == deep["matches"][mode]["n"], mode)
    print("Legal lesson lab   unit tests, 6 pairs, 4 transfer cases, 6 overlap tables")


def cues(folder):
    run(folder, "cue.py")
    out = run(folder, "compare.py")
    require(all(token in out for token in ["64.62%", "19.41%", "57.46%", "+0.2713"]),
            "cue comparison")
    for bishop, expected in [("Bc4", 20), ("Be2", 0)]:
        board = chess.Board()
        for san in ("e4", "e5", "Qh5", "Nc6", bishop):
            board.push_san(san)
        moves = list(board.legal_moves)
        count = 0
        for move in moves:
            board.push(move)
            count += any(board.san(reply).endswith("#") for reply in board.legal_moves)
            board.pop()
        require((len(moves), count) == (28, expected), bishop)
        board.push_san("Nf6")
        board.push_san("Qxf7")
        require([board.san(m) for m in board.legal_moves] ==
                ([] if bishop == "Bc4" else ["Kxf7"]), bishop)
    print("Cue experiment   policy transitions, exact probabilities, 56 opening branches")


def tutor(folder, simulation):
    run(folder, "test.py")
    run(folder, "power.py")
    names = ["power"]
    if simulation:
        run(folder, "simulate.py", "--players", "16384", "--seed", "941273")
        names.extend(("switch", "stress"))
    for name in names:
        path = f"{name}.csv"
        require((folder / path).read_text() == (BASE / folder.name / path).read_text(), path)
    print("Tutor   unit tests and regenerated " + ", ".join(names) + " tables")


def games(paths):
    total = plies = 0
    for file in paths:
        with file.open(encoding="utf-8") as stream:
            while (game := chess.pgn.read_game(stream)) is not None:
                require(not game.errors, file.name)
                branches = [game]
                while branches:
                    node = branches.pop()
                    for move in node.variations:
                        require(move.move in node.board().legal_moves, file.name)
                        plies += 1
                        branches.append(move)
                total += 1
    require((total, plies) == (6, 70), "wrong number of games or plies")
    print(f"Practice PGNs   {total} games, {plies} legal plies including variations")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--simulation", action="store_true", help="also replay all ten simulations")
    args = cli.parse_args()
    if not shutil.which("node"):
        raise SystemExit("Install Node 24 to run the routing and scoring checks.")
    personal()
    knight()
    openings()
    puzzle_replay()
    pattern_replay()
    with TemporaryDirectory() as tmp:
        def scratch(name):
            return shutil.copytree(BASE / name, Path(tmp) / name,
                                   ignore=shutil.ignore_patterns("node_modules", "__pycache__",
                                                                 "*.zst", ".venv", "run"))
        worksheets(scratch("personal-protocol"))
        print(run(BASE / "agent-trial", "node", "check-routes.mjs").strip())
        lab = BASE / "legal-lesson-lab"
        library(lab)
        agency = scratch("human-agency")
        run(agency, "-m", "unittest", "-q")
        require(json.loads(run(agency, "sweep.py")) == load(agency.name, "sweep.json"),
                "rook lesson sweep")
        print("Rook lesson   unit tests, 471 one-piece additions, 12 false repairs rejected")
        cues(BASE / "observe-only")
        tutor(scratch("fair-tutor"), args.simulation)
        bank = BASE / "transfer-bank"
        print(run(bank, "bank.py", "bank.json", "--horizon").strip())
        print(run(bank, "proof_faults.py", "bank.json").strip())
        opening = BASE / "testbed"
        run(opening, "replay/demo.py")
        print(run(opening, "replay/check.py").strip())
        games([lab / "examples/sample.pgn", opening / "Questions.pgn", opening / "Worked-lines.pgn"])
    print("Supplemental checks passed.")


if __name__ == "__main__":
    main()
