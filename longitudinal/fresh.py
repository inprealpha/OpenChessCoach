# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for offline replay of the four 2014 archives.
"""Reproduce the first-visit samples from the fixed six-ply positions."""
from collections import defaultdict
import json
from pathlib import Path

import chess

import archive

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'evidence'
DIGESTS = [s.split()[0] for s in (ROOT / 'fresh-digests.txt').read_text().splitlines()]
VALIDATION = [s.split()[0] for s in (ROOT / 'validation-digests.txt').read_text().splitlines()]


def read(name):
    return json.loads((DATA / (name + '.json')).read_text())


def monthly(month, accounts, allowed, local, digest=None):
    """Stream, validate and retain only the selected positions in working memory."""
    canonical_paths = {}
    canonical_clocks = {}
    legal = {}
    stats = dict(year=2014, corrected=0, invalid=0)
    result = defaultdict(list)
    cache = {}
    for g in archive.read_month(month, accounts, stats, local=local):
        if not g.answer and g.path not in archive.BY_PATH:
            continue
        if g.path not in cache:
            if len(cache) >= 60000:
                cache.clear()
            fen = archive.board(b' '.join(g.path).decode()).fen()
            cache[g.path] = fen if fen in allowed else None
        fen = cache[g.path]
        if fen is None:
            continue
        if fen == archive.TARGET:
            assert archive.BY_PATH[g.path] <= 4
        if fen not in legal:
            pos = chess.Board(fen)
            legal[fen] = {pos.san(m).encode(): pos.san(m).encode() for m in pos.legal_moves}
        answer = g.answer
        if answer and answer not in legal[fen]:
            pos = chess.Board(fen)
            try:
                answer = pos.san(pos.parse_san(answer.decode())).encode()
            except ValueError:
                stats['invalid'] += 1
                continue
            stats['corrected'] += 1
        result[fen].append(g._replace(path=canonical_paths.setdefault(g.path, g.path),
                                      clock=canonical_clocks.setdefault(g.clock, g.clock),
                                      answer=legal[fen][answer] if answer else b''))
    if stats['sha256'] != (DIGESTS[month - 1] if digest is None else digest):
        raise OSError('archive digest mismatch')
    return stats, result


def sample(local, months=(1, 2), digests=DIGESTS):
    allowed = {r['fen'] for r in read('boards')}
    assert len(allowed) == 378 and archive.TARGET not in allowed
    observations = {k: [] for k in sorted(allowed)}
    allowed.add(archive.TARGET)
    accounts, files, target = {}, [], []
    for month, digest in zip(months, digests, strict=True):
        stats, retained = monthly(month, accounts, allowed, local, digest)
        files.append(stats)
        target.extend(retained.pop(archive.TARGET, []))
        for fen, rows in retained.items():
            observations[fen].extend(rows)
        print('Verified archive', month, stats['games'], 'games', sum(map(len, retained.values())),
              'selected non-focal decisions', flush=True)
    accounts.clear()
    for games in [target, *observations.values()]:
        games.sort(key=lambda g: g.time)
    return files, target, observations
