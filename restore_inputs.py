"""Rebuild only the missing prefixes of two experiments in a separate local copy."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import chess

ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / 'input-checks.json').read_text())


def require(test, why):
    if not test:
        raise ValueError(why)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n').encode()


def recover(games):
    """Match all source candidates in memory. Keep only the necessary UCI prefix."""
    buckets = {}
    output = {}
    aliases = {}
    for record in CONFIG:
        diagram, name = record['diagrams'], record['target']
        rows = [json.loads(line) for line in (ROOT / diagram).read_text().splitlines()]
        output[name] = [None] * len(rows)
        for i, obj in enumerate(rows):
            probe = obj['history']
            buckets.setdefault((probe['plies'], probe['board']), []).append(
                (name, i, obj, probe['check']))
    for key, moves in games:
        board = chess.Board()
        prefix = []
        for u in moves:
            board.push_uci(u)
            prefix.append(u)
            for name, i, data, expected in buckets.get((len(prefix), board.fen()), ()):
                candidate = data.copy()
                candidate['history'] = ' '.join(prefix)
                if 'key' in candidate:
                    candidate['key'] = key
                raw = encode(candidate)
                if sha(raw) == expected:
                    output[name][i] = raw
                    if 'key' in candidate:
                        aliases[data['key']] = key
    resolved = {}
    for record in CONFIG:
        name = record['target']
        rows = output[name]
        require(all(rows), 'Could not match every input for ' + name)
        raw = b''.join(rows)
        require(sha(raw) == record['sha256'], 'Unexpected content for ' + name)
        resolved[name] = raw
    require(len(aliases) == 205, 'Unexpected number of timing cases')
    return resolved, aliases


def local(csv):
    sys.path.insert(0, str(ROOT / 'delayed'))
    from rebuild_inputs import sample
    _, rows = sample(csv)
    require(len(rows) == 256, 'Unexpected cohort')
    for row in rows:
        key = sha(('timing-case-v1|' + row['id']).encode())[:16]
        board = chess.Board()
        yield key, [board.push_san(san).uci() for san in row['moves'].split()]


def working_copy(dest, resolved, aliases):
    """Copy locked files needed by the two experiments to a new private directory."""
    import re
    require(not dest.resolve().is_relative_to(ROOT), 'Choose a directory outside the release')
    pattern = re.compile('|'.join(map(re.escape, aliases)))
    outputs = dict(resolved)
    for line in (ROOT / 'SHA256SUMS').read_text().splitlines():
        digest, name = line.split('  ', 1)
        p = Path(name)
        require(not p.is_absolute() and '..' not in p.parts, 'Unsafe manifest entry')
        if p.parts[0] not in ('intent', 'transfer', 'delayed', 'selection'):
            continue
        payload = (ROOT / p).read_bytes()
        require(sha(payload) == digest, 'Release digest differs for ' + name)
        if name == 'intent/SHA256SUMS':
            continue
        if p.parts[0] == 'intent':
            payload = pattern.sub(lambda m: aliases[m.group()], payload.decode()).encode()
        outputs[name] = payload
    os.umask(0o077)
    dest.mkdir(mode=0o700, exist_ok=False)
    for name, payload in sorted(outputs.items()):
        target = dest / name
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('xb') as f:
            f.write(payload)
    print('Private working copy created. Keep it outside the release.')


if __name__ == '__main__':
    require(__debug__, 'Enable Python assertions for the cohort selector')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('csv', type=Path, help='original public games.csv with unchanged bytes')
    parser.add_argument('--write', type=Path, help='fresh private working directory')
    args = parser.parse_args()
    inputs, aliases = recover(local(args.csv))
    print('Matched 205 timing cases, 379 placement rows and 144 transfer cards.')
    if args.write:
        working_copy(args.write, inputs, aliases)
