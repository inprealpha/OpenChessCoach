"""Prepare the frozen public-data sample privately, or a tiny synthetic smoke set."""
import argparse
from datetime import datetime
from collections import Counter, defaultdict
import gzip
import hashlib
import json
import os
from pathlib import Path
import random
import re
import struct
import time
import urllib.request
import chess
import zstandard as zstd

ARCHIVES = {"2015-04": (317210032, 2), "2015-05": (392158685, 18), "2015-06": (431789169, 14), "2015-11": (667443223, 14)}
MAGIC = bytes.fromhex("502a4d1804000000")
URL = "https://database.lichess.org/standard/lichess_db_standard_rated_{month}.pgn.zst"
HEADER = re.compile(rb'^\[(White|Black|UTCDate|UTCTime|WhiteElo|BlackElo|TimeControl|FEN|Variant) "([^"]*)"\]', re.M)
CLEAN = re.compile(rb"\{[^}]*\}|\d+\.+|\$\d+")
TURNS = (4, 8, 14)
N = 1200
MARKED = defaultdict(set)
PINS = {
  "2015-04": [
    "f45bb455665b345de94b571f6bb7de7e8acb7331a3da94d0a776c02fc8c5a31a",
    "de17773c6df93dac634b89978562e2b27ed1b7c6c66ba62a8d89546e704aeb32"
  ],
  "2015-05": [
    "a0c59ab675f3003d5cd5ddbb977c2165aaa9c641e350d2971f4e8633a7b8c9c8",
    "492860af2ce48e1de219b44ae8cbf356b7c4d50f99c3e621e15fa9a5598ba933",
    "df7d3702401fcfde003645624b651e095355fabe79b2c80acdbaa4f073d18722",
    "149a3e3e7672a3433a8a103b8cbf87eefaeb9be6a15195262ba91898f886f93e",
    "1c77283801b172b473ca062bb4e50b76a57590d98302f835ecefbabdf6ff0a5a",
    "2b33cbabe8ac6c42c2b4ec9e84687b153d6e6d8545d3f5ab7f0015ed4dfa3c70",
    "93eb9aa8ec82fcc2aaa76743264f6f5572ada59e387cbd40731b26bcc9d2d156",
    "f4744f39faf5a92c9c63ec159bb123ac5b656a2e00a689c24b3d7b5010887d32",
    "97c5a34415bcc2209ae5e30dc2e5706066d39ea62afaa7edd7d81608ce3cc183",
    "c7ed9e648b50b9cbed94f715aaf72a8520b0d2075409b74e1c658c3846d04270",
    "7f8ae92d35f47605d07a62c2bd97a57d9596742519e2484d64b0ae764efcb551",
    "aa63bbf8cc3e037cb98484c5cdf405bcc03c923ef0b1c6103a655fc3c64bab6d",
    "59911df57bd9e5eb9e1e4ee6ede044ee998b57932501c4b5d5754b0fcdc7a243",
    "e4af6dcd7b171c0342b4c13782e97a9492cd25c721b4918824d51f5f29fdc880",
    "109b355bd7f26f9037a0dffca1e63cd5bf2585f7cf9af207b2e3f0b8ddc2a6f8",
    "b7e88f3ad47cde5c951627dfd70b6eea9cc32601279636ad34dfc7d6b5a23308",
    "88d1873423eb7225aebb5f3d778b2ba1bd970d7db7d0cd7726d40683c00aee80",
    "22533327d0aa410ce37ec9a0bbd1755ed02cf5c430b45d3ea86f98c358eedaac"
  ],
  "2015-06": [
    "aea0959e4422c4f84bc72e8b1c484632865e7b919cfa87cb597cf67530ce3854",
    "20aa02bdc7edb054f8f62adf9549c5d018f00f0a4f56ced4ed2514a517576840",
    "bd3c58286f342979ab748ccc6bca78d772ec294c0ecead6288fc767f1f6d2556",
    "98e54cd04f751bd11c4428cbf804e634d1ea3c6fd86b5dd9e0e648283d18b987",
    "8ba8f009528be10e1d18894cc916a347e29a823e0d9a3c62c1ebdd51e26ee369",
    "e20bf94a782f838d2ad80e4db6eb4e56ac8f3f18cabae7fe07474116b5af7b7b",
    "8ec23fc788c770ca54769451d370c5f1bf476ad39187256b4c5d1d6a1e190a4f",
    "b91eccf1ad14c492591588e978bb3b234956fa5c9f97b818c56d6619485176ac",
    "e10550d979ba1d95851a7469c671f920c61838175fcaac925916fec3f78e9cbf",
    "85b5f0fd0cf12ed37bf172b7cd1f9764bbe29f8b91c741fd97f15a5ab3873245",
    "9b0f244ff24ae21a19aefe78a556e6df8c0581a669f94880320e677826253ab5",
    "6a2ae451c49bbd01d17b42ebb1ad238affc6870ff07be9020b49ad8ebe4f2668",
    "b363636354f456f0a32df7a9f4fca3d2512aa1fde07340953cc3ecfdfaf3629f",
    "df30ff8761069e373fa0aa2255473a69b4e419e32aaa7b988f6b3df2ac3e560a"
  ]
}


def digest(b):
    return hashlib.sha256(b).hexdigest()


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    encoded = json.dumps(obj, separators=(",", ":"), allow_nan=False).encode()
    partial = path.with_name(path.name + ".part")
    if path.suffix == ".gz":
        encoded = gzip.compress(encoded, compresslevel=3, mtime=0)
    partial.write_bytes(encoded)
    os.replace(partial, path)
    return digest(encoded)


def load(path):
    if path.suffix == ".gz":
        with gzip.open(path, "rt") as f:
            return json.load(f)
    return json.loads(path.read_bytes())


def public_range(month, start, length):
    expected, _ = ARCHIVES[month]
    end = start + length - 1
    assert end < expected
    req = urllib.request.Request(URL.format(month=month),
                                 headers={"Range": f"bytes={start}-{end}"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                if r.status != 206 or r.headers.get("Content-Range") != f"bytes {start}-{end}/{expected}":
                    raise ValueError(f"Unexpected Content-Range for {month}")
                chunk = r.read(length + 1)
                if len(chunk) != length:
                    raise OSError("Incomplete transfer")
                return chunk
        except OSError:
            if attempt == 3:
                raise
            time.sleep(1 + attempt)


def frames(month, manifest, directory=None, write_dir=None):
    expected, count = ARCHIVES[month]
    pos = 0
    for j in range(count):
        if directory is None:
            raw = public_range(month, pos, 8_000_000)
        else:
            file = directory / f"{month}-{j:02d}.zst"
            if file.is_file():
                raw = file.read_bytes()
            else:
                with (directory / f"lichess_db_standard_rated_{month}.pgn.zst").open("rb") as src:
                    src.seek(pos)
                    raw = src.read(8_000_000)
        assert raw[:8] == MAGIC
        total = 12 + struct.unpack_from("<I", raw, 8)[0]
        if total > len(raw):
            if directory is not None:
                raise ValueError("Missing bytes in the staged source")
            raw += public_range(month, pos + len(raw), total - len(raw))
        packed = raw[:total]
        assert zstd.get_frame_parameters(packed[12:]).has_checksum
        expanded = zstd.ZstdDecompressor().decompress(packed[12:], max_output_size=100_000_000,
                                                        allow_extra_data=False)
        if month in PINS:
            assert digest(packed) == PINS[month][j], "Public frame differs from frozen source"
        manifest.append({"month": month, "start": pos, "length": total, "sha256": digest(packed)})
        if write_dir is not None:
            save_as = write_dir / f"{month}-{j:02d}.zst"
            save_as.write_bytes(packed)
        pos += total
        print("frame", month, j+1, "of", count, "compressed_bytes", total, flush=True)
        yield expanded


def records(month, blocks, report):
    incomplete = b""
    idx = 0
    marker = b"\n[Event "
    for block in blocks:
        sections = (incomplete + block).split(marker)
        incomplete = b"[Event " + sections.pop()
        for section in sections:
            idx += 1
            report["records"] += 1
            head, sep, moves = section.partition(b"\n\n")
            if not sep:
                report["malformed"] += 1
                continue
            h = dict(HEADER.findall(head))
            try:
                if (b"FEN" in h or h.get(b"Variant", b"Standard") != b"Standard"
                        or h[b"UTCDate"][:7].replace(b".", b"-").decode() != month):
                    continue
                names = h[b"White"].lower(), h[b"Black"].lower()
                if names[0] == names[1] or set(names) & {b"", b"?", b"anonymous"}:
                    continue
                ratings = int(h[b"WhiteElo"]), int(h[b"BlackElo"])
                base, increment = map(int, h[b"TimeControl"].split(b"+"))
                clock = base + 40*increment
                if not (180 <= clock < 1800):
                    continue
                pace = int(clock >= 480)
                if b"(" in moves or b")" in moves:
                    continue
                san = [w for w in CLEAN.sub(b" ", moves).split() if w[:1] in b"abcdefghKQRBNO"]
                if len(san) < 28:
                    continue
                plain = [w.rstrip(b"!?") for w in san[:28]]
                if plain != san[:28]:
                    MARKED[month].add(idx)
                    report["marked_prefixes"] += 1
                san = plain
                date = h[b"UTCDate"] + b"T" + h[b"UTCTime"]
                # The digests are transient sampling keys. They never leave this process.
                players = tuple(hashlib.sha256(b"history-study/v1/" + x).digest()[:16] for x in names)
                report["eligible_games"] += 1
                yield (idx, date, players, ratings, pace, b" ".join(san[:28]).decode("ascii"))
            except (KeyError, ValueError):
                report["malformed"] += 1
    # The last frame ends mid-record and no later event marker certifies it.
    report["boundary_fragments_discarded"] += 1


def boardkey(board):
    return board.fen(en_passant="legal").rsplit(" ", 2)[0]


def bucket(r):
    return int(r >= 1400) + int(r >= 1700)


def train_pool(raw):
    phases, cells, boards = defaultdict(Counter), defaultdict(Counter), defaultdict(Counter)
    n = invalid = 0
    for _, _, _, ratings, pace, san in raw:
        b = chess.Board()
        events = []
        try:
            for ply, token in enumerate(san.split()):
                side, t = ply % 2, ply // 2 + 1
                m = b.parse_san(token)
                if t in TURNS and 1100 <= ratings[side] < 2000:
                    key = f"{side}/{t}"
                    label = f"{key}/{bucket(ratings[side])}/{pace}"
                    events.append((key, label, boardkey(b), m.uci()))
                b.push(m)
        except ValueError:
            invalid += 1
            continue
        for phase, cell, board, move in events:
            phases[phase][move] += 1
            cells[cell][move] += 1
            boards[board][move] += 1
        n += 1
        if n == 40000:
            break
    return {"n": n, "invalid": invalid, "phases": phases, "cells": cells, "boards": boards}


def prior(pool, key, turn, side, rating, pace, legal):
    phase = f"{side}/{turn}"
    cell = f"{phase}/{bucket(rating)}/{pace}"
    other = pool["phases"].get(phase, {})
    p = {m: other.get(m, 0) + 1 for m in legal}
    total = sum(p.values())
    for source, strength in ((pool["cells"].get(cell, {}), 10), (pool["boards"].get(key, {}), 4)):
        p = {m: source.get(m, 0) + strength * v / total for m, v in p.items()}
        total = sum(p.values())
    return {m: v/total for m, v in p.items()}


def capture(raw, allow=None):
    slots = defaultdict(list)
    for idx, date, players, ratings, pace, san in raw:
        for s in (0, 1):
            key = players[s], s
            if allow is not None and key not in allow:
                continue
            if 1100 <= ratings[s] < 2000:
                slots[key].append((date, idx, ratings[s], ratings[1-s], pace, san))
    return slots


def usable(games, cap, reverse, invalid):
    selected = []
    for row in sorted(games, reverse=reverse):
        board = chess.Board()
        try:
            for token in row[-1].split():
                board.push_san(token)
        except ValueError:
            invalid["invalid_examined_prefixes"] += 1
            continue
        selected.append(row)
        if len(selected) == cap:
            break
    return sorted(selected)


def day_gap(last, next_start):
    form = "%Y.%m.%dT%H:%M:%S"
    dates = [datetime.strptime(value[:19].decode("ascii"), form) for value in (last,next_start)]
    return round((dates[1]-dates[0]).total_seconds()/86400, 3)


def cohort(early, later, invalid):
    candidates = sorted({u for u, s in later if len(later[u, s]) >= 8 and len(early[u, s]) >= 12})
    used_early, used_late = set(), set()
    profiles, keys = [], []
    for u in candidates:
        options = []
        for s in (0, 1):
            prior_games = [g for g in early.get((u, s), ()) if g[1] not in used_early]
            next_games = [g for g in later.get((u, s), ()) if g[1] not in used_late]
            if len(prior_games) < 12 or len(next_games) < 8:
                continue
            train = usable(prior_games, 24, True, invalid)
            test = usable(next_games, 8, False, invalid)
            if len(train) >= 12 and len(test) == 8:
                options.append((len(train), int(u[-1] % 2 == s), s, train, test))
        if not options:
            continue
        _, _, side, train, test = max(options)
        used_early.update(g[1] for g in train)
        used_late.update(g[1] for g in test)
        keys.append((u,side,train[-1][0]))
        profiles.append({"side": side, "train": [g[2:] for g in train], "test": [g[2:] for g in test],
                         "train_marked": [g[1] in MARKED["2015-05"] for g in train],
                         "test_marked": [g[1] in MARKED["2015-06"] for g in test],
                         "test_gap": day_gap(train[-1][0],test[0][0])})
        if len(profiles) == N:
            break
    return profiles, len(candidates), keys


def followup(profiles, keys, raw, invalid):
    later = capture(raw, {(u,s) for u,s,_ in keys})
    used = set()
    for p, (u,s,date) in zip(profiles, keys):
        games = [g for g in later.get((u,s),()) if g[1] not in used]
        late = usable(games, 8, False, invalid)
        if len(late) < 4:
            late = []
        used.update(g[1] for g in late)
        p["late"] = [g[2:] for g in late]
        p["late_marked"] = [g[1] in MARKED["2015-11"] for g in late]
        p["late_gap"] = day_gap(date, late[0][0]) if late else None


def matches(profiles):
    groups = defaultdict(list)
    by_side = defaultdict(list)
    pairs = {}
    for i, profile in enumerate(profiles):
        games = profile["train"]
        mean = sum(g[0] for g in games)/len(games)
        pace = int(sum(g[2] for g in games) > len(games)/2)
        groups[profile["side"], pace].append((mean, i))
        by_side[profile["side"]].append((mean, i))
    for (side, pace), items in groups.items():
        xs = [i for _, i in sorted(items)]
        if len(xs) == 1:
            options = [(abs(mean-items[0][0]), i) for mean, i in by_side[side] if i != xs[0]]
            if not options:
                raise ValueError("No eligible same-side comparison")
            pairs[xs[0]] = min(options)[1]
            continue
        if len(xs) % 2:
            a, b, c = xs[-3:]
            pairs.update({a: b, b: c, c: a})
            xs = xs[:-3]
        for a, b in zip(xs[::2], xs[1::2]):
            pairs.update({a: b, b: a})
    assert len(pairs) == len(profiles) and all(k != v for k, v in pairs.items())
    return [pairs[i] for i in range(len(profiles))]


def toy():
    rng = random.Random(321)
    def synthetic():
        while True:
            b = chess.Board()
            moves = []
            for _ in range(28):
                legal = sorted(b.legal_moves, key=lambda m: m.uci())
                if not legal:
                    break
                move = rng.choice(legal)
                moves.append(b.san(move))
                b.push(move)
            if len(moves) == 28:
                return " ".join(moves)
    pool = train_pool([(i, None, (), (1400, 1500), 0, synthetic()) for i in range(12)])
    profiles = []
    for side in [0, 0, 1, 1]:
        games = [(1550, 1480, 0, synthetic()) for _ in range(8)]
        profiles.append({"side": side, "train": games[:4], "test": games[4:],
                         "late": [(1510,1550,1,synthetic()) for _ in range(4)],
                         "test_gap": 26., "late_gap": 180.,
                         **{phase+"_marked":[False,True,False,True] for phase in ("train","test","late")}})
    return profiles, pool


def prepare(out, directory=None, smoke=False):
    out.mkdir(parents=True, exist_ok=True)
    state = out / "private"
    state.mkdir(exist_ok=True)
    manifest, stats = [], {}
    if smoke:
        profiles, pool = toy()
        candidates = len(profiles)
    else:
        def read(month):
            counts = Counter()
            stats[month] = counts
            return records(month, frames(month, manifest, directory), counts)
        raw = read("2015-04")
        pool = train_pool(raw)
        # Consume any leftover April input for the source manifest.
        for _ in raw:
            pass
        early = capture(read("2015-05"))
        eligible = {k for k, records_ in early.items() if len(records_) >= 12}
        later = capture(read("2015-06"), eligible)
        stats["source_validation"] = Counter(pool_invalid=pool["invalid"])
        profiles, candidates, keys = cohort(early, later, stats["source_validation"])
        assert profiles and pool["n"] > 0
        del early, eligible, later
        followup(profiles,keys,read("2015-11"),stats["source_validation"])
    placebo = matches(profiles)
    pool_hash = save(state / "pool.json.gz", pool)
    users_hash = save(state / "inputs.json.gz", {"profiles": profiles, "placebo": placebo})
    train_n = sum(len(p["train"]) for p in profiles)
    summary = {"synthetic": smoke, "frames": manifest, "eligibility": stats, "candidate_accounts": candidates,
               "accounts": len(profiles), "pool_games": pool["n"], "training_games": train_n,
               "test_games": sum(len(p["test"]) for p in profiles),
               "pool_sha256": pool_hash, "input_sha256": users_hash}
    summary["sensitivity"] = "posthoc-suffix-v1"
    summary["late_games"] = sum(len(p["late"]) for p in profiles)
    summary["late_accounts"] = sum(bool(p["late"]) for p in profiles)
    for stage in ("train","test","late"):
        summary[stage+"_marked"] = sum(sum(p[stage+"_marked"]) for p in profiles)
    for stage in ("test","late"):
        days = sorted(p[stage+"_gap"] for p in profiles if p[stage+"_gap"] is not None)
        if days:
            summary[stage+"_elapsed_days_p10_p50_p90"] = [days[int(len(days)*q)] for q in (.1,.5,.9)]
    save(out / "sample.json", summary)
    print("sample", {k: v for k,v in summary.items() if k not in ["frames","eligibility"]}, flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--archives", type=Path)
    p.add_argument("--fetch-only", action="store_true")
    p.add_argument("--smoke", action="store_true")
    args = p.parse_args()
    os.umask(0o077)
    if args.fetch_only:
        args.out.mkdir(parents=True, exist_ok=True)
        manifest = []
        for month in ARCHIVES:
            for _ in frames(month, manifest, write_dir=args.out):
                pass
        save(args.out / "downloads.json", manifest)
    else:
        prepare(args.out, args.archives, args.smoke)
