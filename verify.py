#!/usr/bin/env python3
"""Verify this field-notes release locally with the Python standard library."""
from __future__ import annotations

import argparse
import collections
import gzip
import hashlib
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent


def require(ok, detail):
    if not ok:
        raise SystemExit(detail)


def digest(b):
    return hashlib.sha256(b).hexdigest()


def inventory(root, name="SHA256SUMS"):
    rows = {}
    for line in (root / name).read_text(encoding="utf-8").splitlines():
        value, separator, filename = line.partition("  ")
        require(separator and re.fullmatch(r"[0-9a-f]{64}", value), "Invalid checksum list")
        path = Path(filename)
        require(not path.is_absolute() and ".." not in path.parts and str(path) == filename,
                "Unsafe checksum path")
        require(filename not in rows, "Duplicate manifest entry")
        target = root / path
        require(target.is_file() and target.resolve() == target, "Missing or linked file " + filename)
        require(digest(target.read_bytes()) == value, "Digest differs for " + filename)
        rows[filename] = value
    return rows


def headings(text):
    seen = collections.Counter()
    result = set()
    for title in re.findall(r"^#{1,6}\s+(.+)$", text, re.M):
        title = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", title)
        title = re.sub(r"<[^>]+>", "", html.unescape(title))
        base = re.sub(r"[^\w\- ]", "", title.strip().lower()).replace(" ", "-")
        result.add(base if not seen[base] else f"{base}-{seen[base]}")
        seen[base] += 1
    return result


def check_links(root, names):
    docs = {p: (root / p).read_text(encoding="utf-8") for p in names if p.endswith(".md")}
    ids = {p: headings(t) for p, t in docs.items()}
    local = external = 0
    errors = []
    for page, text in docs.items():
        base = root / page
        for m in re.finditer(r"!?\[[^\]\n]*\]\(([^\s)]+)(?:\s+[\"'][^)]+[\"'])?\)", text):
            target = m.group(1)
            url = urlsplit(target)
            if url.scheme in ("http", "https"):
                external += 1
                if not url.hostname or url.username or re.search(r"\b[A-Z]+_SHA\b", target):
                    errors.append(f"{page} has an invalid web link")
                continue
            local += 1
            line = text.count("\n", 0, m.start()) + 1
            linked = (base.parent / unquote(url.path)).resolve() if url.path else base
            if url.scheme or url.netloc or not linked.is_relative_to(root):
                errors.append(f"{page} line {line} leaves the published tree")
                continue
            name = linked.relative_to(root).as_posix()
            if name not in names and not any(p.startswith(name + "/") for p in names):
                errors.append(f"{page} line {line} is missing {name}")
            elif url.fragment and name in docs and unquote(url.fragment) not in ids[name]:
                errors.append(f"{page} line {line} has no matching heading in {name}")
    require(not errors, "\n".join(errors))
    print(f"Checked {local} local references in {len(docs)} Markdown files. "
          f"{external} web links were not contacted.")


def structure(root, files, strict):
    if strict:
        observed = {p.relative_to(root).as_posix() for p in root.rglob("*")
                    if ".git" not in p.parts and (p.is_file() or p.is_symlink())}
        extra = observed - files - {"SHA256SUMS"}
        require(not extra, f"Unlisted items in the checkout ({len(extra)})")
    for name in sorted(files):
        path = root / name
        if path.name == "SHA256SUMS":
            inventory(path.parent)
        if name.endswith((".json", ".json.gz", ".jsonl", ".jsonl.gz")):
            content = gzip.decompress(path.read_bytes()) if name.endswith(".gz") else path.read_bytes()
            if ".jsonl" in name:
                for line in content.splitlines():
                    if line.strip():
                        json.loads(line)
            else:
                json.loads(content)
    print(f"Verified {len(files)} release hashes, chapter checksum lists and JSON formats.")


def replay(full):
    plans = [
        ("selection/clocked", "check.py"),
        ("selection/january", "score.py", "--check"),
        ("selection", "score.py", "--check"),
        ("matching", "score.py", "--check"),
        ("longitudinal", "check.py"),
        ("testbed", "replay/check.py"),
        ("transfer", "counts.py"),
        ("transfer", "check_comparison.py"),
        ("lesson-ecology/return-match-lab", "audit.py"),
        ("worker-cost", "startup.py"),
        ("response-time", "check.py"),
        ("king-return", "verify.py", "2014-09.json", "2015-09.json"),
        ("escape-audit", "verify.py"),
        ("legal-cost", "check.py"),
        ("legal-cost", "steps.py"),
        ("exhibits", "check.py", *(["--full"] if full else [])),
    ]
    if full:
        plans.extend([
            ("boards", "check.py"),
            ("longitudinal", "-m", "unittest", "discover", "-s", "."),
            ("field-checks", "check.py", "--simulation"),
            ("player-theory", "-m", "unittest", "-q"),
            ("player-theory", "reproduce.py", "--check"),
            ("mind-reader", "-m", "unittest", "-q"),
            ("intent", "src/test_plan.py"),
            ("real-fork-audit", "check.py"),
            ("real-fork-audit", "sensitivity.py"),
        ])
    for folder, *args in plans:
        print("Running", folder, *args, flush=True)
        subprocess.run([sys.executable, "-B", *args], cwd=ROOT / folder, check=True,
                       env={**os.environ, "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1"})


def main():
    require(__debug__ and os.environ.get("PYTHONOPTIMIZE", "") in ("", "0"),
            "Run with assertions enabled")
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--strict", action="store_true", help="Reject unlisted files except Git metadata")
    runs = cli.add_mutually_exclusive_group()
    runs.add_argument("--tables", action="store_true", help="Rerun selected standard-library checks")
    runs.add_argument("--full", action="store_true", help="Also run the local chess and simulation tests")
    args = cli.parse_args()
    files = set(inventory(ROOT))
    structure(ROOT, files, args.strict)
    check_links(ROOT, files | {"SHA256SUMS"})
    if args.tables or args.full:
        replay(args.full)
        inventory(ROOT)
        print("Selected replays passed and the recorded files still match.")


if __name__ == "__main__":
    main()
