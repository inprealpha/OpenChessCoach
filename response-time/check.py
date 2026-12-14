"""Validate the two collections of disposable-app observations and print medians."""
from pathlib import Path
import json
from statistics import median

here = Path(__file__).resolve().parent


def rows(name, tag):
    data = [json.loads(line) for line in (here / f"{name}-{tag}.jsonl").read_text().splitlines()]
    header, *values, end = data
    assert end == {"unchanged": True}
    assert header["browser"] == {"chrome": "chromium", "webkit": "webkit"}[tag]
    assert header["depth"] == 10 and header["viewport"] == [393, 659, 3]
    assert header["checks"] == 10
    return header, values


def report(browser):
    info, runs = rows("replies", browser)
    assert info["count"] == 8 and len(runs) == 32
    i = 0
    for n in range(1, 9):
        for move in (["a3b4", "h2h3"] if n % 2 else ["h2h3", "a3b4"]):
            for attempt in ["first", "retry"]:
                sample = runs[i]
                i += 1
                assert (sample["round"], sample["uci"], sample["attempt"]) == (n, move, attempt)
                assert 0 <= sample["player"] <= sample["opponent"] <= sample["frame"]
                assert sample["reply"] == "e4f3"
    for uci in ["a3b4", "h2h3"]:
        for attempt in ["first", "retry"]:
            group = [v for v in runs if v["uci"] == uci and v["attempt"] == attempt]
            replies = [v["opponent"] for v in group]
            values = [median(v[k] for v in group) for k in ["player", "opponent", "frame"]]
            print(browser, uci, attempt, len(group), *[f"{value:.1f}" for value in values],
                  f"range {min(replies):.1f}–{max(replies):.1f}")
    _, interrupted = rows("held", browser)
    saved, dismissed, delayed = interrupted
    assert all(x["loads"] > 0 for x in interrupted)
    assert saved["test"] == "saved" and saved["replyWhileHeld"]
    assert dismissed["test"] == "dismissed" and dismissed["stillInReview"]
    assert delayed["test"] == "delayed" and delayed["unblockedAtMs"] >= 11500
    assert delayed["note"] and delayed["lateMoveDiscarded"] and delayed["oneReplyAfterRequest"]


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run with assertions enabled")
    for tag in ("chrome", "webkit"):
        report(tag)
    print("64 automatic replies and six interruptions checked.")
