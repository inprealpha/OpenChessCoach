"""Post-freeze metadata check. Reproduce event tags for the modern clock window."""

import io
import re
import sys
from collections import Counter
from hashlib import sha256
from pathlib import Path

import zstandard

source = Path(sys.argv[1])
assert (
    sha256(source.read_bytes()).hexdigest()
    == "aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635"
)
counts = Counter()
with source.open("rb") as f:
    for line in io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(f), encoding="utf8"):
        if line.startswith("[Event "):
            tag = re.search(r"\b(rapid|blitz|bullet|classical|correspondence)\b", line.lower())
            category = tag.group(1) if tag else "unspecified"
        if line.startswith("[TimeControl "):
            clock = re.search(r'"(\d+)\+(\d+)"', line)
            if clock and 480 <= int(clock.group(1)) + 40 * int(clock.group(2)) < 1500:
                counts[category] += 1
assert counts == {"classical": 39080}
print(dict(counts))
