"""Replay one cue through historical exposures. No public player-level keys."""

from __future__ import annotations

import argparse
import json
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

from history import load, replay
from matrix import FORECAST, FROZEN, NAMES, PLANS
from memory import Ledger


def replay_ledger(data, matrix):
    start = time.perf_counter()
    db = np.load(matrix)
    if str(db["hash"]) != FROZEN:
        raise ValueError("Evidence language changed")
    rows = load(data)
    chosen = db["z"][db["ix"], FORECAST.index("H1")]
    opportunities = db["x"][:, NAMES.index("H1_risk")] > 0
    by_person = defaultdict(list)
    for j in np.flatnonzero(opportunities):
        r = rows[j]
        by_person[r["p"]].append((r, int(chosen[j])))
    aggregate = Counter()
    example = None
    for history in by_person.values():
        ledger = Ledger(PLANS[0])
        labels = []
        start_day = history[0][0]["d"]
        active = False
        offered = False
        retired = False
        trial = False
        public = []
        for record, chosen_risk in history:
            day = record["d"]
            b = replay(record)
            out = ledger.ingest(day, record["g"], b, b.parse_uci(record["m"]))
            if out == "duplicate":
                aggregate["deduplicated"] += 1
                continue
            expected = "defended" if not record["y"] else "matched" if chosen_risk else "other"
            if out != expected:
                raise ValueError("Independent observation replay failed")
            if trial:
                aggregate["subsequent_observation"] += 1
                aggregate["subsequent_" + out] += 1
                trial = False
            state = ledger.digest(day)
            labels.append(state["status"])
            public.append(dict(day_offset=day - start_day, result=out, **state))
            if state["status"] == "offer" and not offered:
                offered = True
                active = True
                trial = True
            if active and state["status"] == "rest":
                active = False
                retired = True
                if example is None and len(public) <= 10:
                    example = public[:]
        aggregate["people"] += 1
        aggregate["eligible_events"] += len(labels)
        aggregate["ever_offer"] += int(offered)
        aggregate["later_rest"] += int(retired)
    return dict(
        events=aggregate,
        illustration=example,
        selection="First prefix of at most ten entries that activates a cue and later rests it.",
        seconds=round(time.perf_counter() - start, 2),
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("events")
    p.add_argument("matrix")
    p.add_argument("result")
    args = p.parse_args()
    r = replay_ledger(args.events, args.matrix)
    Path(args.result).write_text(json.dumps(r, indent=2) + "\n")
    print(json.dumps(r["events"]))
