"""Assemble a private study directory while keeping the release free of game data."""
import argparse
import subprocess
import sys
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
FROZEN = HERE / "frozen"
LOCK = "4884ae52a32dcf4b6515ca67d2abfdbe322ee3f27a10d60a65137e3ab789afec"


def prepare(mirror, january, frames, out):
    manifest = (FROZEN / "LOCK.sha256").read_bytes()
    assert sha256(manifest).hexdigest() == LOCK
    out.mkdir(exist_ok=False)
    subset = []
    for line in manifest.decode().splitlines():
        digest, name = line.split("  ")
        if name in ("README.md", "smoke.json"):
            continue
        if name not in ("input.json", "clocks.json"):
            raw = (FROZEN / name).read_bytes()
            assert sha256(raw).hexdigest() == digest
            (out / name).write_bytes(raw)
        subset.append(line)
    (out / "SHA256SUMS").write_text("\n".join(subset)+"\n")
    subprocess.run([sys.executable, "-B", out / "sample.py", mirror, january, frames, out], check=True)
    subprocess.run(["sha256sum", "-c", "--quiet", "SHA256SUMS"], cwd=out, check=True)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable Python assertions.")
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("mirror","january","frames","out"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    prepare(args.mirror, args.january, args.frames, args.out)
