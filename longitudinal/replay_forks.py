# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for offline replay of the four 2014 archives.
"""Exploratory count of opportunities to compare two recorded continuations.

Read the two local archives with January and February 2014 file labels.
Use UTC start dates for this comparison and print only aggregate counts.
"""
import argparse
from collections import Counter, defaultdict
from functools import lru_cache
import json
from pathlib import Path
from typing import NamedTuple

import archive
import chess

ROOT = Path(archive.__file__).resolve().parent
CHECKS = [s.split()[0] for s in (ROOT / 'fresh-digests.txt').read_text().splitlines()]
FENS = {r['fen']: r['fen'] for r in json.loads((ROOT / 'evidence' / 'boards.json').read_text())}


class Visit(NamedTuple):
    time: bytes
    w: int
    b: int
    we: int
    answer: str
    branch: tuple


@lru_cache(100000)
def decode(path):
    return FENS.get(archive.board(b' '.join(path).decode()).fen())


@lru_cache(None)
def move(fen, san):
    pos = chess.Board(fen)
    step = pos.parse_san(san)
    pos.push(step)
    return step, pos.fen()


def read(local):
    accounts, groups = {}, defaultdict(list)
    for month, expected in enumerate(CHECKS, 1):
        info, observations = {}, Counter()
        for game in archive.read_month(month, accounts, info, local=local, branch=True):
            if not game.answer or not (fen := decode(game.path)):
                continue
            row = Visit(game.time, game.white, game.black, game.we,
                        game.answer.decode(), tuple(t.decode() for t in game.branch))
            groups[(fen, row.w)].append(row)
            observations[game.time[:7].decode()] += 1
        if info['sha256'] != expected:
            raise OSError('archive digest mismatch')
        print('Verified archive', month, 'records by UTC month', dict(observations))
    return groups


def compare(fen, visits):
    earlier = sorted((g for g in visits if g.time[:7] == b'2014.01'), key=lambda g: g.time)
    later = sorted((g for g in visits if g.time[:7] == b'2014.02'), key=lambda g: g.time)
    if not later:
        return
    assert len(later) == 1 or later[0].time < later[1].time
    focal = later[0]
    yield 'first_visit', focal
    if not earlier:
        return
    yield 'prior_history', focal
    plan, after_plan = move(fen, focal.answer)
    same = [g for g in earlier if move(fen, g.answer)[0] == plan]
    if not same:
        return
    yield 'repeated_fourth', focal
    if len(focal.branch) < 2:
        return
    reply, after_reply = move(after_plan, focal.branch[0])
    choices = [(g, move(after_plan, g.branch[0])) for g in same if g.branch]
    if any(opponent == reply for g, (opponent, _) in choices):
        return
    candidates = [(g, board) for g, (_, board) in choices if len(g.branch) >= 2]
    if not candidates:
        return
    yield 'new_reply_and_two_fifths', focal
    assert len(candidates) == 1 or candidates[-2][0].time < candidates[-1][0].time
    prior, old_position = candidates[-1]
    earlier_choice = move(old_position, prior.branch[1])[0]
    current_choice = move(after_reply, focal.branch[1])[0]
    if earlier_choice not in chess.Board(after_reply).legal_moves:
        return
    yield 'prior_fifth_legal', focal
    if earlier_choice == current_choice:
        yield 'prior_fifth_repeated', focal


def count(groups):
    results = {}
    for name, lo, hi in [('all', 0, 100000), ('1300s', 1300, 1400)]:
        counts, accounts = Counter(), defaultdict(set)
        for (fen, white), visits in groups.items():
            for stage, focal in compare(fen, visits):
                if lo <= focal.we < hi:
                    counts[stage] += 1
                    accounts[stage].add(white)
        results[name] = {k: {'decisions': n, 'accounts': len(accounts[k])}
                         for k, n in counts.items()}
    return results


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--local', type=Path, required=True)
    data = count(read(parser.parse_args().local))
    if data != json.loads((ROOT / 'evidence' / 'forks.json').read_text()):
        raise ValueError('Changed-reply counts differ from the archived results.')
    print(json.dumps(data, indent=2))
