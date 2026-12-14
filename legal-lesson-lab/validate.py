"""Replay packaged studies with Stockfish and re-evaluate all supplied scores."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from certify import finish
from coach import BASE, read_studies, verify
from engine import Engine
from retrieval import library
from transfer import PACK, certify_game, verify_example


def validate(engine):
    bank, _ = library()
    t = time.perf_counter()
    report = dict(engine=engine.name, study_checks={}, transfer_checks={})
    for name, d in read_studies().items():
        verify(d)
        fresh = finish(d, engine)
        report["study_checks"][name] = dict(
            same_defense=(fresh["defense"] == d["defense"]),
            same_escapes=(fresh["escapes"] == d["escapes"]),
            same_scores=all(
                old[p]["cp"] == new[p]["cp"] and old[p]["mate"] == new[p]["mate"]
                for old, new in zip(d["checks"], fresh["checks"])
                for p in ("best_original", "best_sibling", "antecedent", "capture", "defense")
            ),
        )
    for name, d in json.loads(PACK.read_text()).items():
        verify_example(d, bank[name])
        source = {k: v for k, v in d.items() if k not in ("defense", "checks", "engine")}
        fresh = certify_game(source, engine)
        report["transfer_checks"][name] = dict(
            same_defense=(fresh["defense"] == d["defense"]),
            same_scores=all(
                old[p]["cp"] == new[p]["cp"]
                for old, new in zip(d["checks"], fresh["checks"])
                for p in ("best", "defense")
            ),
        )
    decoy = json.loads((BASE / "examples" / "unstable.json").read_text())
    try:
        finish(decoy, engine)
        report["known_decoy_rejected"] = False
    except ValueError:
        report["known_decoy_rejected"] = True
    report["all_match"] = (
        all(
            all(v.values())
            for subset in ("study_checks", "transfer_checks")
            for v in report[subset].values()
        )
        and report["known_decoy_rejected"]
    )
    report["wall_seconds"] = round(time.perf_counter() - t, 3)
    return report


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--engine")
    ap.add_argument("--report", type=Path)
    args = ap.parse_args()
    with Engine(args.engine) as sf:
        result = validate(sf)
    if args.report:
        args.report.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))
    if not result["all_match"]:
        raise SystemExit("Engine results differ from the packaged release")
