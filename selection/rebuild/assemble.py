"""Only aggregate evidence leaves the rebuild directory."""

import json
import sys
from pathlib import Path

import repeat
import single
import stability


def assemble(folder):
    return dict(
        cohort=json.loads((folder / "cohort.json").read_text()),
        repeat=repeat.summarize(folder),
        single=single.aggregate(folder),
        horizon=stability.horizon_checks(folder),
    )


if __name__ == "__main__":
    work, output = map(Path, sys.argv[1:])
    data = assemble(work)
    output.write_text(json.dumps(data, sort_keys=True, indent=2) + "\n")
    print("Wrote", output.name)
