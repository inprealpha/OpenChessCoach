"""Create the deidentified public replication input. No outcomes are read into the sample."""

import argparse
import csv
import io
import json
import re
from collections import Counter
from hashlib import sha256
from pathlib import Path

import zstandard

MIRROR = "e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129"
ARCHIVE = "aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635"
SEED = "OpenChessCoach-public-replication-2013-01-v1|"
SIDES = ("white", "black")


def digest(s):
    return sha256(s.encode()).digest()


def band(rating):
    return sum(rating >= cutoff for cutoff in (1200, 1500, 1800))


def san_tokens(line):
    line = re.sub(r"\{[^}]*\}|\$\d+|\b\d+\.(?:\.\.)?|[!?]+", " ", line)
    text = line.split()
    if text and text[-1] in ("*", "1-0", "0-1", "1/2-1/2"):
        text.pop()
    return text


def records(archive):
    """This month's archive has one movetext line per game."""
    fields = {
        "White",
        "Black",
        "WhiteElo",
        "BlackElo",
        "TimeControl",
        "Site",
        "FEN",
        "SetUp",
        "Variant",
        "WhiteTitle",
        "BlackTitle",
    }
    with archive.open("rb") as stream:
        tags = {}
        for line in io.TextIOWrapper(
            zstandard.ZstdDecompressor().stream_reader(stream), encoding="utf8"
        ):
            if line.startswith("["):
                k, v = line[1:-1].split(" ", 1)
                if k in fields:
                    tags[k] = v.strip().strip("]")[1:-1]
            elif line.strip():
                yield tags, line
                tags = {}


def sample(mirror, archive):
    assert sha256(mirror.read_bytes()).hexdigest() == MIRROR
    assert sha256(archive.read_bytes()).hexdigest() == ARCHIVE
    with mirror.open(encoding="utf8", newline="") as f:
        prior = list(csv.DictReader(f))
    names = {r[k].casefold() for r in prior for k in ("black_id", "white_id")}
    ids = {r["id"] for r in prior}
    seen = {digest(" ".join(san_tokens(r["moves"]))) for r in prior}
    rows = []
    flow = Counter()
    for tags, raw in records(archive):
        flow["games"] += 1
        try:
            users = tuple(tags[k].casefold() for k in ("White", "Black"))
            gid = tags["Site"].rstrip("/").rsplit("/", 1)[-1]
            ratings = int(tags["WhiteElo"]), int(tags["BlackElo"])
            sec, inc = map(int, tags["TimeControl"].split("+"))
        except (ValueError, KeyError):
            continue
        if not 480 <= sec + 40 * inc < 1500:
            continue
        if tags.get("SetUp") == "1" or "FEN" in tags or tags.get("Variant", "Standard") != "Standard":
            continue
        if min(ratings) < 100 or max(ratings) > 3500:
            continue
        if tags.get("WhiteTitle") == "BOT" or tags.get("BlackTitle") == "BOT":
            continue
        if users[0] == users[1] or any(u in ("", "?", "anonymous", "computer") for u in users):
            continue
        if not re.fullmatch(r"[a-zA-Z0-9]{8}", gid):
            continue
        tokens = san_tokens(raw)
        if len(tokens) < 9:
            continue
        flow["eligible"] += 1
        moves = " ".join(tokens)
        if names.intersection(users) or gid in ids or digest(moves) in seen:
            continue
        rows.append((gid, users, ratings, moves))
    flow["afterExclusions"] = len(rows)
    flow["distinctHandles"] = len({u for r in rows for u in r[1]})
    counts = Counter(band(rating) for row in rows for rating in row[2])
    order = sorted(
        (digest(SEED + r[0] + "|" + side), i, j)
        for i, r in enumerate(rows)
        for j, side in enumerate(SIDES)
    )
    used, occupied, texts = set(), set(), set()
    sample = []
    for b in (0, 3, 1, 2):
        left = 192
        for _, i, j in order:
            gid, handles, ratings, moves = rows[i]
            if band(ratings[j]) != b:
                continue
            if gid in used or occupied.intersection(handles) or moves in texts:
                continue
            used.add(gid)
            occupied.update(handles)
            texts.add(moves)
            sample.append(
                dict(
                    band=b, side=SIDES[j], rating=ratings[j], opponentRating=ratings[1 - j], moves=moves
                )
            )
            left -= 1
            if not left:
                break
        assert not left
    flow["selected"] = len(sample)
    flow["plies"] = sum(len(g["moves"].split()) for g in sample)
    flow["rootCap"] = sum(
        len(range(9 + (g["side"] == "black"), min(160, len(g["moves"].split())) + 1, 2)) for g in sample
    )
    assert list(flow.values()) == [121332, 38332, 34663, 3242, 768, 48608, 21116]
    assert len(occupied) == 1536 and len(used) == len(texts) == 768
    for g in sample:
        assert all(re.fullmatch(r"[KQRBNOa-h1-8x=+#-]+", tok) for tok in g["moves"].split())
    return dict(flow=dict(flow), siteCounts=[counts[j] for j in range(4)], games=sample)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mirror", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = sample(args.mirror, args.archive)
    args.output.write_bytes((json.dumps(data, sort_keys=True, separators=(",", ":")) + "\n").encode())
    print(data["flow"], data["siteCounts"])
    print(sha256(args.output.read_bytes()).hexdigest())
