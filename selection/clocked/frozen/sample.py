"""Recreate the two private files from two prior sources and eight modern Lichess slices."""
import argparse
import csv
import io
import json
import re
from collections import Counter
from hashlib import sha256
from pathlib import Path

import zstandard as zstd

MIRROR = "e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129"
ARCHIVE = "aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635"
SEED = "OpenChessCoach-clocked-2022-25-v1|"
SIDES = ("white", "black")
TARGET = 20
HERE = Path(__file__).resolve().parent
FRAMES = json.loads((HERE / "frames.json").read_text())
TAGS = re.compile(r'^\[(\w+) "(.*)"\]$', re.M)
ANNOTATIONS = re.compile(r"\{[^}]*\}|\$\d+|\b\d+\.(?:\.\.)?|[!?]+")
TOKENS = re.compile(r"\{[^}]*\}|\$\d+|\b\d+\.(?:\.\.)?|[^\s{]+")
CLOCK = re.compile(r"\[%clk (\d+):(\d\d):(\d\d)\]")
RESULTS = {"*", "1-0", "0-1", "1/2-1/2"}
SAN = re.compile(r"[KQRBNOa-h1-8x=+#-]+")


def digest(s):
    return sha256(s.encode()).digest()


def band(rating):
    return sum(rating >= cutoff for cutoff in (1200, 1500, 1800))


def san(line):
    tokens = ANNOTATIONS.sub(" ", line).split()
    if tokens and tokens[-1] in RESULTS:
        tokens.pop()
    return " ".join(tokens)


def prior_sources(csv_source, jan_source):
    names, ids, texts = set(), set(), set()

    def prior(white, black, game, raw):
        names.update((white.casefold(), black.casefold()))
        ids.add(game)
        texts.add(digest(san(raw)))

    assert sha256(csv_source.read_bytes()).hexdigest() == MIRROR
    assert sha256(jan_source.read_bytes()).hexdigest() == ARCHIVE
    with csv_source.open(encoding="utf8", newline="") as f:
        for row in csv.DictReader(f):
            prior(row["white_id"], row["black_id"], row["id"], row["moves"])
    assert len(names) == 15635
    count = 0
    with jan_source.open("rb") as f:
        tags = {}
        for line in io.TextIOWrapper(zstd.ZstdDecompressor().stream_reader(f), encoding="utf8"):
            if line.startswith("["):
                match = TAGS.match(line)
                if match and match[1] in {"White", "Black", "Site"}:
                    tags[match[1]] = match[2]
            elif line.strip():
                prior(tags["White"], tags["Black"], tags["Site"].rstrip("/").rsplit("/", 1)[-1], line)
                count += 1
                tags = {}
    assert count == 121332
    return names, ids, texts


def records(folder, month):
    compressed = (folder / (month + ".zst")).read_bytes()
    assert sha256(compressed).hexdigest() == FRAMES[month]["sha256"]
    raw = zstd.ZstdDecompressor().decompress(
        compressed[12:], max_output_size=100_000_000, allow_extra_data=False
    )
    # Only PGNs bracketed on both sides by complete event boundaries.
    for block in raw.split(b"\n\n[Event ")[1:-1]:
        header, moves = block.decode("utf8").split("\n\n")
        yield dict(TAGS.findall("[Event " + header)), moves


def with_clocks(line):
    """Each clock tag applies after the preceding SAN token, including its increment."""
    moves, after = [], []
    for m in TOKENS.finditer(line):
        s = m.group()
        if s.startswith("{"):
            c = CLOCK.search(s)
            if c:
                assert after and after[-1] is None
                h, mi, sec = map(int, c.groups())
                assert mi < 60 and sec < 60
                after[-1] = 3600 * h + 60 * mi + sec
        elif s in RESULTS or s.startswith("$") or s.endswith("."):
            continue
        else:
            s = s.rstrip("!?")
            if s:
                assert SAN.fullmatch(s)
                moves.append(s)
                after.append(None)
    assert " ".join(moves) == san(line)
    return moves, after


def sample(csv_source, jan_source, frames):
    prior_users, prior_ids, prior_texts = prior_sources(csv_source, jan_source)
    prior_counts = dict(handles=len(prior_users), gameIds=len(prior_ids), texts=len(prior_texts))
    users, ids, texts = set(), set(), set()
    flow, counts, times = {}, {}, {}
    games, clocks = [], []
    for month in sorted(FRAMES):
        available = []
        f = Counter()
        c = Counter()
        utc = []
        for tags, raw in records(frames, month):
            f["games"] += 1
            utc.append(tags["UTCDate"] + " " + tags["UTCTime"])
            try:
                handles = tuple(tags[k].casefold() for k in ("White", "Black"))
                gid = tags["Site"].rstrip("/").rsplit("/", 1)[-1]
                ratings = int(tags["WhiteElo"]), int(tags["BlackElo"])
                base, increment = map(int, tags["TimeControl"].split("+"))
            except (ValueError, KeyError):
                continue
            total = base + 40 * increment
            if not 180 <= total < 1500:
                continue
            pool = "rapid" if total >= 480 else "blitz"
            if tags.get("SetUp") == "1" or "FEN" in tags or tags.get("Variant", "Standard") != "Standard":
                continue
            if min(ratings) < 100 or max(ratings) > 3500:
                continue
            if tags.get("WhiteTitle") == "BOT" or tags.get("BlackTitle") == "BOT":
                continue
            if handles[0] == handles[1] or any(u in ("", "?", "anonymous", "computer") for u in handles):
                continue
            if not re.fullmatch(r"[a-zA-Z0-9]{8}", gid):
                continue
            tokens, after = with_clocks(raw)
            if len(tokens) < 9 or None in after[6:8]:
                continue
            f["eligible"] += 1
            moves = " ".join(tokens)
            text_id = digest(moves)
            if prior_users.intersection(handles) or gid in prior_ids or text_id in prior_texts:
                continue
            f["afterPrior"] += 1
            for r in ratings:
                c[(pool, band(r))] += 1
            available.append((gid, handles, ratings, pool, moves, text_id, after))
        order = sorted(
            (digest(SEED + r[0] + "|" + side), i, j)
            for i, r in enumerate(available)
            for j, side in enumerate(SIDES)
        )
        counts[month] = {speed: [c[(speed, b)] for b in range(4)] for speed in ("rapid", "blitz")}
        times[month] = [min(utc), max(utc)]
        for speed in ("rapid", "blitz"):
            for b in (0, 3, 1, 2):
                left = TARGET
                for _, i, j in order:
                    gid, handles, ratings, pool, moves, text_id, after = available[i]
                    if speed != pool or band(ratings[j]) != b:
                        continue
                    if gid in ids or users.intersection(handles) or text_id in texts:
                        continue
                    users.update(handles)
                    ids.add(gid)
                    texts.add(text_id)
                    games.append(dict(month=month, pool=speed, band=b, side=SIDES[j],
                                      rating=ratings[j], opponentRating=ratings[1-j], moves=moves))
                    # The mover's previous move was at one-based ply p-2. Never use clock p.
                    plys = range(9+j, min(160, len(after))+1, 2)
                    clocks.append([after[p-3] for p in plys])
                    f["selected"] += 1
                    f["plies"] += len(after)
                    f["rootCap"] += len(plys)
                    f["missingBefore"] += sum(t is None for t in clocks[-1])
                    left -= 1
                    if not left:
                        break
                assert left == 0, (month, speed, b, left)
        flow[month] = dict(f)
        print(month, dict(f), flush=True)
    assert len(users) == 2 * len(games) and len(ids) == len(texts) == len(games) == TARGET * 64
    assert users.isdisjoint(prior_users) and ids.isdisjoint(prior_ids) and texts.isdisjoint(prior_texts)
    return dict(prior=prior_counts, flow=flow, siteCounts=counts, windows=times, games=games), clocks


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("mirror", "january", "frames", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    data, clocks = sample(args.mirror, args.january, args.frames)
    args.output.mkdir(exist_ok=True)
    for name, obj in (("input.json", data), ("clocks.json", clocks)):
        out = args.output / name
        out.write_bytes((json.dumps(obj, sort_keys=True, separators=(",", ":")) + "\n").encode())
        print(sha256(out.read_bytes()).hexdigest(), name)
    print(data["prior"])
    print(sum((Counter(row) for row in data["flow"].values()), Counter()))
