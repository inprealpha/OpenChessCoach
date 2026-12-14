"""Get one whole, checksummed pzstd frame from each of eight predefined windows."""
import json
import struct
import subprocess
import sys
from hashlib import sha256
from pathlib import Path

import zstandard as zstd

FILES = {
    "2022-02": 27971810913,
    "2022-08": 29984806278,
    "2023-05": 33724525615,
    "2023-11": 30047560534,
    "2024-03": 31053615321,
    "2024-09": 28565025781,
    "2025-04": 29846260634,
    "2025-10": 29858966473,
}
SEED = "OpenChessCoach-clocked-frame-v1|"
MAGIC = bytes.fromhex("502a4d1804000000")
HERE = Path(__file__).resolve().parent


def fetch(month, size, i):
    jitter = int.from_bytes(sha256((SEED + month).encode()).digest()[:4], "big")
    start = size * ((((3 * i + 1) % 8) << 32) + jitter) // (8 << 32)
    end = start + 9_999_999
    assert end < size
    url = f"https://database.lichess.org/standard/lichess_db_standard_rated_{month}.pgn.zst"
    raw = subprocess.check_output([
        "curl", "-fsSL", "--range", f"{start}-{end}", "--max-time", "120",
        "--max-filesize", str(end - start + 1), "-D", "-", url,
    ])
    header, block = raw[:-(end - start + 1)], raw[-(end - start + 1):]
    assert f"content-range: bytes {start}-{end}/{size}".encode() in header.lower()
    ix = block.index(MAGIC)
    length = struct.unpack("<I", block[ix + 8:ix + 12])[0]
    frame = block[ix:ix + 12 + length]
    assert len(frame) == length + 12
    params = zstd.get_frame_parameters(frame[12:])
    assert params.has_checksum
    expanded = zstd.ZstdDecompressor().decompress(frame[12:], max_output_size=100_000_000, allow_extra_data=False)
    assert len(expanded) > 10_000_000
    record = dict(url=url, size=size, windowStart=start, windowEnd=end,
                  start=start + ix, end=start + ix + 11 + length,
                  sha256=sha256(frame).hexdigest())
    return frame, record


def main():
    dest = Path(sys.argv[1])
    dest.mkdir(exist_ok=True)
    manifest = HERE / "frames.json"
    known = json.loads(manifest.read_text())
    assert set(known) == set(FILES)
    for i, (month, size) in enumerate(FILES.items()):
        name = dest / (month + ".zst")
        if name.exists() and month in known:
            assert sha256(name.read_bytes()).hexdigest() == known[month]["sha256"]
            continue
        frame, rec = fetch(month, size, i)
        assert rec == known[month]
        name.write_bytes(frame)
        print(month, rec["start"], len(frame), rec["sha256"], flush=True)


if __name__ == "__main__":
    main()
