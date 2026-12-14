"""Select both cohorts from the pinned public CSV. Discard names and source IDs."""

import csv
import json
import sys
from collections import Counter, defaultdict
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from statistics import median

CSV_SHA = "e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129"


def digest(text):
    return sha256(text.encode()).hexdigest()


def band(rating):
    return sum(rating >= cut for cut in (1200, 1500, 1800))


def clean(row):
    minutes, delta = map(int, row["increment_code"].split("+"))
    stamp = row["created_at"]
    return (
        row["rated"].lower() == "true"
        and len(stamp) == 13
        and stamp.isdigit()
        and 480 <= 60 * minutes + 40 * delta < 1500
    )


def users(r):
    return {r[s + "_id"].lower() for s in ("white", "black")}


def record(row, side):
    other = "white" if side == "black" else "black"
    return dict(
        side=side,
        moves=row["moves"],
        rating=int(row[side + "_rating"]),
        opponentRating=int(row[other + "_rating"]),
        stamp=int(row["created_at"]),
        finish=int(row["last_move_at"]),
        winner=row["winner"],
    )


def select(source):
    assert sha256(source.read_bytes()).hexdigest() == CSV_SHA
    with source.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    teams = defaultdict(dict)
    candidates = []
    rapid = [r for r in rows if clean(r)]
    for row in rapid:
        for side in ("white", "black"):
            member = row[side + "_id"].lower()
            teams[member][row["id"]] = (row, side)
            if len(row["moves"].split()) >= 9:
                seed = digest("occ-fresh-v2|" + row["id"] + "|" + side)
                candidates.append((seed, row, side))
    buckets = defaultdict(list)
    for member, games in teams.items():
        seq, times, lines = [], set(), set()
        for r, side in sorted(games.values(), key=lambda t: (t[0]["created_at"], t[0]["id"])):
            if r["created_at"] in times or r["moves"] in lines:
                continue
            seq.append((r, side))
            times.add(r["created_at"])
            lines.add(r["moves"])
            if len(seq) == 12:
                break
        if len(seq) == 12:
            k = band(median(int(r[s + "_rating"]) for r, s in seq[:8]))
            buckets[k].append((digest("occ-v1|" + member), seq))

    ids, lines, primary_users = set(), set(), set()
    primary, repeat_accounts = [], set()
    participant_sets = [set(), set()]
    indexed_sets = [set(), set()]
    for k in range(4):
        count = 0
        for _, seq in sorted(buckets[k]):
            if any(r["id"] in ids for r, _ in seq):
                continue
            p = count * 4 + k
            for j, (r, side) in enumerate(seq):
                ids.add(r["id"])
                lines.add(r["moves"])
                primary_users.update(users(r))
                repeat_accounts.add(r[side + "_id"].lower())
                participant_sets[int(p >= 16)].update(users(r))
                indexed_sets[int(p >= 16)].add(r[side + "_id"].lower())
                primary.append(dict(player=p, band=k, game=j, **record(r, side)))
            count += 1
            if count == 12:
                break
        assert count == 12
    primary.sort(key=lambda g: (g["player"], g["game"]))
    assert len(primary) == len(ids) == 576 and len(repeat_accounts) == 48

    assert not indexed_sets[0] & participant_sets[1]
    assert not indexed_sets[1] & participant_sets[0]
    banned = set()
    for r in rows:
        if r["id"] in ids or r["moves"] in lines:
            banned.update(users(r))
    total_banned = len(banned)
    secondary, counts, single_users = [], Counter(), set()
    for _, row, side in sorted(candidates, key=lambda v: v[0]):
        if users(row) & banned or row["id"] in ids or row["moves"] in lines:
            continue
        k = band(int(row[side + "_rating"]))
        if counts[k] == 64:
            continue
        secondary.append(dict(player=len(secondary), band=k, game=0, **record(row, side)))
        ids.add(row["id"])
        lines.add(row["moves"])
        single_users.update(users(row))
        banned.update(users(row))
        counts[k] += 1
    assert len(secondary) == 256 and len(single_users) == 512
    assert single_users.isdisjoint(primary_users) and len(ids) == 832

    def dates(rows):
        stamps = [g["stamp"] for g in rows]
        return [str(datetime.fromtimestamp(t / 1000, UTC).date()) for t in (min(stamps), max(stamps))]

    facts = dict(
        csvRows=len(rows),
        ratedByClockRows=len(rapid),
        distinctRapidGames=len(set(r["id"] for r in rapid)),
        repeatPoolByBand=[len(buckets[b]) for b in range(4)],
        repeatUsersBothSides=len(primary_users),
        banned=total_banned,
        sharedOpponents=len(participant_sets[0] & participant_sets[1]),
        sharedUsers=len(single_users & primary_users),
        singleUsersBothSides=len(single_users),
        repeatUniqueMovetexts=len(set(g["moves"] for g in primary)),
        dates=[dates(primary), dates(secondary)],
        plies=[sum(len(g["moves"].split()) for g in s) for s in (primary, secondary)],
    )
    return primary, secondary, facts


if __name__ == "__main__":
    source, dest = map(Path, sys.argv[1:])
    dest.mkdir(parents=True, exist_ok=True)
    for name, data in zip(("sample", "fresh", "cohort"), select(source), strict=True):
        (dest / (name + ".json")).write_text(json.dumps(data))
    print(json.dumps(data, indent=2))
