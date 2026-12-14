"""Optional rebuild from historical scores. Requires no credentials or private logs."""

import argparse, collections, hashlib, io, json, random, urllib.request, zipfile
from pathlib import Path
import chess, chess.pgn
from positions import KINDS, describe, key

ARCHIVES = {
    "Anderssen": (
        "Anderssen, Adolf",
        "a7b44e18652e06058dd36f32d10e3f425bf645a1aa71703714494209f01175d4",
    ),
    "Blackburne": (
        "Blackburne, Joseph Henry",
        "93a78e2b9c9b99231ecdd929334aa50f0db63630401ffb9bf4d25f4d845771da",
    ),
    "Chigorin": (
        "Chigorin, Mikhail",
        "a0f2d72830ae1b94bb16e5ea293f5347f6ec6f56080fdaa80ac246918c4c43df",
    ),
    "Morphy": ("Morphy, Paul", "0fbc42563014f6467a0ce7356d23cfb50ddc6a35b72a4f84b3030240caaaf93e"),
    "Steinitz": (
        "Steinitz, William",
        "b402eb57e0f64ad1291221bc89654a87e1eb1e9c015ff364e3fd31dee0cb593b",
    ),
    "Zukertort": (
        "Zukertort, Johannes Hermann",
        "55dc6b42fc143f23e48b23b5321a0f7ddd3c5c1aa3282f2770534386b990806c",
    ),
}


def source(folder, download):
    seen = set()
    for name, (player, digest) in ARCHIVES.items():
        path = folder / (name + ".zip")
        if download and not path.is_file():
            folder.mkdir(parents=True, exist_ok=True)
            req = urllib.request.Request(f"https://www.pgnmentor.com/players/{name}.zip")
            path.write_bytes(urllib.request.urlopen(req, timeout=60).read())
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Unexpected PGN archive revision for {name}")
        z = zipfile.ZipFile(io.BytesIO(data))
        f = io.StringIO(z.read(name + ".pgn").decode("latin1"))
        index = 0
        while g := chess.pgn.read_game(f):
            index += 1
            if g.errors or g.board().fen() != chess.STARTING_FEN:
                continue
            moves = list(g.mainline_moves())
            game = key([m.uci() for m in moves])
            if game in seen:
                continue
            seen.add(game)
            white = g.headers.get("White", "").strip() == player
            black = g.headers.get("Black", "").strip() == player
            if white == black:
                continue
            yield name, index, g.headers["Date"][:4], game, moves, white


def extract(folder, download):
    # Intentionally separate eligibility for a general move forecast from the assisted probes.
    trials = collections.defaultdict(list)
    choices, seen_fen = [], set()
    rng = random.Random(775)
    for name, number, year, game, moves, player in source(folder, download):
        b = chess.Board()
        minimum_ply = 12 + int(game[:4], 16) % 30
        chosen = False
        for ply, m in enumerate(moves, 1):
            if ply > 10:
                for d in b.attackers(not b.turn, m.to_square):
                    if b.piece_type_at(d) == chess.KING:
                        continue
                    facts = describe(b, m, d)
                    if not facts or (facts[0] == "free" and rng.random() > 0.006):
                        continue
                    row = dict(
                        game=game,
                        source=f"{name}/{number}",
                        ply=ply,
                        fen=b.fen(),
                        move=m.uci(),
                        defender=chess.square_name(d),
                    )
                    b.push(m)
                    post = b.board_fen()
                    b.pop()
                    trials[facts[0]].append((row, post))
            prior_capture = b.is_capture(m) and not b.is_en_passant(m)
            b.push(m)
            if (
                chosen
                or b.turn != player
                or ply < minimum_ply
                or not prior_capture
                or ply >= len(moves)
                or not year.isdigit()
            ):
                continue
            to = m.to_square
            recaps = [x.uci() for x in b.legal_moves if x.to_square == to]
            # Select before inspecting the actual reply.
            if not recaps or len(recaps) == b.legal_moves.count() or b.board_fen() in seen_fen:
                continue
            seen_fen.add(b.board_fen())
            chosen = True
            start = b.copy(stack=True)
            tail = [start.pop().uci() for _ in range(7)][::-1]
            choices.append(
                dict(
                    game=game,
                    source=f"{name}/{number}",
                    ply=ply + 1,
                    year=int(year),
                    player=name,
                    startFen=start.fen(),
                    moves=tail,
                    recaptures=recaps,
                    actual=moves[ply].uci(),
                    check=b.is_check(),
                    role=b.piece_type_at(to),
                    count=len(recaps),
                    phase=min(3, ply // 20),
                )
            )
    selected, used, boards = [], set(), set()
    for kind in sorted(KINDS, key=lambda k: len(trials[k])):
        rows = trials[kind]
        rng.shuffle(rows)
        count = 0
        for row, post in rows:
            pre = row["fen"].split()[0]
            if row["game"] in used or pre in boards or post in boards:
                continue
            boards.update((pre, post))
            used.add(row["game"])
            row["split"] = "pool" if count < 24 else "test"
            selected.append(row)
            count += 1
            if count == 40:
                break
        print(kind, len(rows), count)
        assert count == 40
    rng.shuffle(selected)
    choices = [x for x in choices if x["game"] not in used]
    for name in ARCHIVES:
        group = sorted(
            [r for r in choices if r["player"] == name], key=lambda r: (r["year"], r["game"])
        )
        split_year = group[int(0.65 * len(group))]["year"]
        for r in group:
            r["split"] = "train" if r["year"] < split_year else "test"
        print(name, len(group), split_year, sum(r["split"] == "test" for r in group))
    return selected, choices


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--archives", type=Path, default=Path("archives"))
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    cases, choices = extract(args.archives, args.download)
    Path("cases.json").write_text(json.dumps(cases, indent=2) + "\n")
    Path("requests.json").write_text(json.dumps(choices, separators=(",", ":")) + "\n")
