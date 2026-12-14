"""Check selected time controls and pre-turn clocks directly against public PGN comments."""
import argparse
import json
import re
from collections import Counter
from hashlib import sha256
from pathlib import Path

import zstandard as zstd

HERE = Path(__file__).resolve().parent
NAMED = re.compile(r"\b(ultraBullet|bullet|blitz|rapid|classical|correspondence)\b", re.I)
NUMBERED = re.compile(r"(?:^|\s)(\d+)(\.{3}|\.)\s+([^\s{]+)\s*\{([^}]*)\}")
CLK = re.compile(r"\[%clk (\d+):(\d\d):(\d\d)\]")


def verify(frames, kit):
    manifest = json.loads((HERE / "frozen/frames.json").read_text())
    data = json.loads((kit / "input.json").read_text())["games"]
    clocks = json.loads((kit / "clocks.json").read_text())
    lookup = {}
    for game, times in zip(data, clocks, strict=True):
        ratings = (game["rating"], game["opponentRating"])
        if game["side"] == "black":
            ratings = ratings[::-1]
        key = (game["month"], ratings, game["moves"])
        assert key not in lookup
        lookup[key] = game, times
    seen = set()
    checks = Counter()
    for month, src in manifest.items():
        raw = (frames / (month + ".zst")).read_bytes()
        assert sha256(raw).hexdigest() == src["sha256"]
        text = zstd.ZstdDecompressor().decompress(raw[12:], max_output_size=100_000_000)
        for chunk in text.split(b"\n\n[Event ")[1:-1]:
            header, line = chunk.decode("utf8").split("\n\n")
            tags = dict(re.findall(r'^\[(Event|TimeControl|WhiteElo|BlackElo) "(.*)"\]$',
                                   "[Event " + header, re.M))
            try:
                base, inc = map(int, tags["TimeControl"].split("+"))
                ratings = int(tags["WhiteElo"]), int(tags["BlackElo"])
            except (ValueError, KeyError):
                continue
            if not 180 <= base+40*inc < 1500:
                continue
            sequence = NUMBERED.findall(line)
            moves = " ".join(m[2].rstrip("!?") for m in sequence)
            key = (month, ratings, moves)
            if key not in lookup:
                continue
            assert key not in seen
            seen.add(key)
            game, before = lookup[key]
            control = "rapid" if base+40*inc >= 480 else "blitz"
            named = NAMED.search(tags["Event"])
            pool = named[1].lower() if named else control
            assert pool == control == game["pool"]
            checks["namedPool" if named else "timeControlFallback"] += 1
            # Independently index PGN clocks by full-move number and side.
            own = "." if game["side"] == "white" else "..."
            by_number = {}
            for number, dots, _, comment in sequence:
                if dots != own:
                    continue
                c = CLK.search(comment)
                assert c and int(number) not in by_number
                h, m, s = map(int, c.groups())
                by_number[int(number)] = 3600*h + 60*m + s
            last = min(80, (len(sequence)+(own=="."))//2)
            expected = [by_number[turn-1] for turn in range(5,last+1)]
            assert before == expected
            checks["verifiedClocks"] += len(expected)
            checks["games"] += 1
    assert len(seen) == len(lookup) == 1280
    assert checks["verifiedClocks"] == 38009
    return dict(checks)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable Python assertions.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("frames", type=Path)
    parser.add_argument("kit", type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.frames, args.kit), indent=2, sort_keys=True))
