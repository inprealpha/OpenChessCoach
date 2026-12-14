"""Optional corpus reconstruction. Python 3.11+, zstandard 0.25.0. No names are written."""
from pathlib import Path
from hashlib import sha256
from urllib.request import Request, urlopen
import json, io, re, sys, zstandard

dest = Path(__file__).resolve().parent
data = Path(sys.argv[1])
records = {}
held_out = {}
for month in ["2013-01", "2025-01"]:
    if len(sys.argv) >= 3:
        b = (Path(sys.argv[2]) / (month + ".zst")).read_bytes()
    else:
        url = f"https://database.lichess.org/standard/lichess_db_standard_rated_{month}.pgn.zst"
        with urlopen(Request(url, headers={"Range": "bytes=0-262143"}), timeout=45) as response:
            b = response.read(262144)
    assert len(b) == 262144
    with zstandard.ZstdDecompressor().stream_reader(io.BytesIO(b)) as reader:
        raw = reader.read().decode("utf-8", "replace")
    games = []
    for game in raw.split("[Event ")[1:-1]:
        section = game.split("\n\n", 1)[-1]
        moves = re.sub(r"\{[^}]*\}", "", section)
        moves = re.sub(r"\d+\.+", "", moves)
        moves = re.sub(r"[?!]", "", moves)
        tokens = moves.split()
        if len(tokens)<3 or tokens[-1] not in ["1-0","0-1","1/2-1/2"]:
            continue
        if any(x in moves for x in ["(",")","[","$"]):
            continue
        games.append(" ".join(tokens[:-1]))
        if len(games) == 700:
            break
    assert len(games) == 700
    print(month, "source prefix SHA-256", sha256(b).hexdigest(), "game count", len(games))
    records[month] = games[:250]
    held_out[month] = games[250:]
puzzles = {}
for file in ["puzzles.json", "theme-puzzles.json"]:
    entries = json.loads((data / file).read_text())
    assert entries["licence"] == "CC0 1.0"
    for p in entries["puzzles"]:
        puzzles[p["id"]] = [p["fen"],p["moves"]]
print("Unique puzzles",len(puzzles))
records["puzzles"] = puzzles
payload = json.dumps(records, separators=(',',':')).encode()
print("corpus.json SHA-256",sha256(payload).hexdigest())
(dest / "corpus.json").write_bytes(payload)

holdout = json.dumps(held_out,separators=(',',':')).encode()
print('reserve.json SHA-256',sha256(holdout).hexdigest())
(dest / 'reserve.json').write_bytes(holdout)
