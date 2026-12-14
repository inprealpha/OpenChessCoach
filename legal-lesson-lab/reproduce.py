"""Rebuild the public-data experiment into a fresh local output directory."""

from __future__ import annotations

import argparse
import hashlib
import os
import subprocess
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
ARCHIVES = {
    "jan": "aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635",
    "feb": "c136acdf343293c45252906fee91e3b561fb26a936979f52dbe04bb649a2fd86",
}


def check(path, digest):
    with open(path, "rb") as f:
        actual = hashlib.file_digest(f, "sha256").hexdigest()
    if actual != digest:
        raise ValueError(f"Unexpected archive content in {path.name}")
    return path


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("january", type=Path)
    cli.add_argument("february", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--engine", type=Path, required=True)
    cli.add_argument(
        "--tokens", action="store_true", help="Include the optional tiktoken benchmark"
    )
    args = cli.parse_args()
    jan = check(args.january.resolve(), ARCHIVES["jan"])
    feb = check(args.february.resolve(), ARCHIVES["feb"])
    root = args.output.resolve()
    root.mkdir(parents=True, exist_ok=False)
    work = root / "local"
    out = root / "results"
    work.mkdir()
    out.mkdir()
    env = os.environ.copy()
    env.update(
        SF=str(args.engine.resolve()),
        PYTHONDONTWRITEBYTECODE="1",
        OMP_NUM_THREADS="1",
        OPENBLAS_NUM_THREADS="1",
        MKL_NUM_THREADS="1",
        NUMEXPR_NUM_THREADS="1",
    )

    def run(script, *params, capture=None):
        print("Running", script, flush=True)
        command = [sys.executable, script + ".py", *map(str, params)]
        if capture:
            with (out / capture).open("w") as f:
                subprocess.run(command, env=env, cwd=BASE, stdout=f, check=True)
        else:
            subprocess.run(command, env=env, cwd=BASE, check=True)

    run("test_coach")
    run("validate", "--report", out / "validation.json")
    run("timing", "--save", out / "latency.json")
    raw = work / "jan_raw.gz"
    h = work / "jan.gz"
    mat = work / "jan.npz"
    new = work / "feb.gz"
    run("extract", jan, raw, capture="extraction.json")
    run("history", jan, raw, h, capture="history.json")
    run("audit", h, "--count", 350, capture="oracle.json")
    run("matrix", h, mat)
    run("compare", mat, out / "comparison.json", out / "coefficients.json")
    run("replay_memory", h, mat, out / "memory.json")
    run(
        "challenge",
        BASE / "examples" / "proposals.json",
        mat,
        out / "coefficients.json",
        capture="triage.json",
    )
    run(
        "moves_study",
        "jan",
        mat,
        out / "move_models.json",
        out / "jan_moves.json",
        "--weights",
        out / "coefficients.json",
    )
    run("siblings", h, out / "sibling_search.json", work / "jan_screens.json")
    run("release", work / "jan_screens.json", out / "jan_depth.json", work / "jan_passed.json")
    run("february", feb, new, capture="february.json")
    run("moves_study", "feb", new, out / "move_models.json", out / "feb_moves.json")
    run("siblings", new, out / "feb_sibling_search.json", work / "feb_screens.json")
    run("release", work / "feb_screens.json", out / "feb_depth.json", work / "feb_passed.json")
    for month in ("jan", "feb"):
        run(
            "contrast_intervals",
            work / f"{month}_screens.json",
            work / f"{month}_passed.json",
            out / f"{month}_intervals.json",
        )
    run("retrieval", new, out / "retrieval.json")
    run("overlap", new, work / "feb_screens.json", work / "feb_passed.json", out / "overlap.json")
    run(
        "transfer",
        "prepare",
        "--evidence",
        out / "retrieval.json",
        "--file",
        work / "transfer.json",
    )
    if args.tokens:
        run("budget", jan, h, out / "budget.json", work / "discovery.json")
    print("Aggregate results are under", out)


if __name__ == "__main__":
    main()
