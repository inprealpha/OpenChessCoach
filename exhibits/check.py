"""Offline checks for OpenChessCoach teaching studies. Use --full for all replays."""
import argparse
import csv
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

BASE = Path(__file__).resolve().parent / "evidence"


def run(folder, *args):
    command = [sys.executable, "-B", *args]
    print("Checking", folder, args[0], flush=True)
    subprocess.run(command, cwd=BASE / folder, check=True)


def regenerate(folder, program, table):
    with TemporaryDirectory() as temp:
        target = Path(temp).resolve() / table
        run(folder, program, "--output", str(target))
        with (BASE / folder / table).open(newline="") as a, target.open(newline="") as b:
            original, generated = list(csv.reader(a)), list(csv.reader(b))
            assert original == generated, table
        print("Matched all", len(original) - 1, "rows in", table, flush=True)


def main():
    if not __debug__ or os.environ.get("PYTHONOPTIMIZE", "") not in ("", "0"):
        raise SystemExit("Enable Python assertions before running these checks.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Add legal move checks and simulations")
    args = parser.parse_args()
    if args.full:
        if not all(importlib.util.find_spec(p) for p in ("chess", "numpy")):
            raise SystemExit("The full checks require the two packages in requirements.txt.")
    for path in (
        "field-checks/tables.py", "one-choice/one-judge/check.py", "matching/score.py",
        "testbed/replay/demo.py", "practical-player/check.py", "retention/check.py",
        "limits/reassignment.py", "observe-only/cue.py", "observe-only/compare.py",
    ):
        item = Path(path)
        run(item.parent, item.name)
    run("one-choice/one-choice", "-m", "unittest")
    regenerate("teaching-policy", "power.py", "power.csv")
    if args.full:
        for path in (
            "field-checks/boards.py", "field-checks/lines.py", "opportunity/audit.py",
            "one-choice/one-choice/imbalance.py", "memory/shortlist.py", "rivals/check.py",
        ):
            item = Path(path)
            run(item.parent, item.name)
        run("teaching-policy", "-m", "unittest")
        regenerate("teaching-policy", "study.py", "study.csv")
    print("Full checks passed." if args.full else "Standard library checks passed.")


if __name__ == "__main__":
    main()
