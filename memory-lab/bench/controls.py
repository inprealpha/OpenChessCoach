"""Secondary controls after observing the tactical and journal primary tasks."""
import argparse
import json
from math import comb
from pathlib import Path
import numpy as np
from cases import ARCHIVE, VALID, TEST, THEMES, load_cases
from journal import ITEMS, build, evaluate, keyword
from dense import Encoder


def tactical():
    cases, _ = load_cases()
    tags = np.array([c["tags"] for c in cases], dtype=int)
    archive, test = tags[:ARCHIVE], tags[-TEST:]
    test = test[test.any(1)]
    matches = (test @ archive.T > 0).sum(1)
    expected = np.mean([1 - comb(ARCHIVE - int(n), 3) / comb(ARCHIVE, 3) for n in matches])
    recent = tags[ARCHIVE - 3:ARCHIVE][::-1]
    return {"expected_uniform_first": round(float(np.mean(matches / ARCHIVE)), 5),
            "expected_uniform_hit3": round(float(expected), 5),
            "frozen_recent_tags": [[t for t, y in zip(THEMES, x) if y] for x in recent]}


def ordinary_journal(model):
    history, questions, goals = build()
    history = history[::2]
    goals = np.where(goals >= 0, goals // 2, -1)
    fts, _ = keyword(history, questions)
    out = {"fts": evaluate(fts, goals)}
    if model:
        encoder = Encoder(model)
        mat = encoder(history)
        dense = np.vstack([encoder([q]) @ mat.T for q in questions])
        out["dense"] = evaluate(dense, goals)
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--model", type=Path)
    p.add_argument("--out", type=Path, default=Path("controls-results.json"))
    args = p.parse_args()
    results = {"uniform_tactics": tactical(), "journal_without_decoys": ordinary_journal(args.model)}
    output = json.dumps(results, indent=2) + "\n"
    args.out.write_text(output)
    print(output)
