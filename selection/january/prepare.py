"""Recreate a local runner in an empty folder from the two public input files."""

import json
import subprocess
import sys
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from shutil import copyfile

ROOT = Path(__file__).resolve().parent
FROZEN = ROOT / "frozen"


def build(mirror, month, dest):
    dest.mkdir(parents=True, exist_ok=True)
    if any(dest.iterdir()):
        raise SystemExit("Choose an empty output directory")
    for f in FROZEN.iterdir():
        if f.is_file():
            copyfile(f, dest / ("SHA256SUMS" if f.name == "LOCK.sha256" else f.name))
    subprocess.run(
        [
            sys.executable,
            "-B",
            str(dest / "sample.py"),
            str(mirror),
            str(month),
            str(dest / "input.json"),
        ],
        check=True,
    )
    # Reconstruct only the two old examples used to check the runner.
    sys.path.insert(0, str(ROOT.parent / "rebuild"))
    from cohort import select

    examples = select(mirror)[1][:2]
    data = {
        "games": [
            {k: x[k] for k in ("band", "side", "rating", "opponentRating", "moves")} for x in examples
        ]
    }
    (dest / "smoke.json").write_bytes(
        (json.dumps(data, sort_keys=True, separators=(",", ":")) + "\n").encode()
    )
    for row in (dest / "SHA256SUMS").read_text().splitlines():
        digest, file = row.split("  ", 1)
        if sha256((dest / file).read_bytes()).hexdigest() != digest:
            raise SystemExit("Digest mismatch for " + file)
    print("Verified the complete study input, two old examples, protocol and runner.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable assertions")
    p = ArgumentParser(description=__doc__)
    p.add_argument("mirror", type=Path)
    p.add_argument("month", type=Path)
    p.add_argument("dest", type=Path)
    args = p.parse_args()
    build(args.mirror, args.month, args.dest)
