# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for offline replay of the four 2014 archives.
"""Read local Lichess standard rated archives without writing game records."""
from __future__ import annotations

import hashlib
import io
from pathlib import Path
import re
from typing import NamedTuple

import chess
import zstandard

HEADER = re.compile(rb'^\[(\w+) "(.*?)"\]\r?$', re.MULTILINE)
SAN = re.compile(
    rb'\b(?:[a-h][1-8]|[a-h]x[a-h][1-8]|[NBRQK][a-h1-8]{0,2}x?[a-h][1-8]|O-O(?:-O)?)(?:=[NBRQ])?[+#]?')
CLEAN = re.compile(rb'\{[^}]*\}|\([^)]*\)')
VALID_EVENTS = (b'Blitz', b'Classical')
RESULTS = (b'1-0', b'0-1', b'1/2-1/2')
FOUR = (
    'e4 e5 Nf3 Bc5 Bc4 Nf6', 'e4 e5 Bc4 Nf6 Nf3 Bc5',
    'e4 e5 Nf3 Nf6 Bc4 Bc5', 'e4 e5 Bc4 Bc5 Nf3 Nf6',
)
TARGET = 'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'


def board(path: str):
    b = chess.Board()
    for san in path.split():
        b.push_san(san)
    return b


BY_PATH = {tuple(k.encode().split()): i + 1 for i, k in enumerate(FOUR)}


class Game(NamedTuple):
    month: int
    time: bytes
    white: int
    black: int
    we: int
    be: int
    blitz: int
    clock: bytes
    path: tuple[bytes, ...]
    answer: bytes
    branch: tuple[bytes, ...] = ()


class Digest:
    def __init__(self, source):
        self.source = source
        self.count = 0
        self.hash = hashlib.sha256()

    def read(self, n=-1):
        data = self.source.read(n)
        self.count += len(data)
        self.hash.update(data)
        return data


def lines(data):
    # Archives have one movetext line per game. Refuse unexpected wrapping.
    while True:
        line = data.readline()
        if not line:
            break
        if not line.strip():
            continue
        if not line.startswith(b'[Event '):
            raise ValueError('unexpected line before header block')
        header = [line]
        for line in data:
            if not line.strip():
                break
            header.append(line)
        pgn = data.readline()
        if not pgn.strip():
            raise ValueError('missing movetext')
        yield dict(HEADER.findall(b''.join(header))), pgn


def read_month(month, accounts, stats, local, *, branch=False):
    filename = f'lichess_db_standard_rated_2014-{month:02d}.pgn.zst'
    inp = Path(local, filename).open('rb')
    stats.update(month=month, games=0, eligible=0, six=0, seven=0)
    with inp:
        digest = Digest(inp)
        with zstandard.ZstdDecompressor().stream_reader(digest, read_across_frames=True, closefd=False) as stream:
            for h, pgn in lines(io.BufferedReader(stream, 2**18)):
                stats['games'] += 1
                event = h[b'Event'].split()
                if (b'Variant' in h or b'FEN' in h or h[b'Result'] not in RESULTS
                    or not h[b'WhiteElo'].isdigit() or not h[b'BlackElo'].isdigit()
                        or event[0] != b'Rated' or event[1] not in VALID_EVENTS):
                    continue
                stats['eligible'] += 1
                if b'{' in pgn or b'(' in pgn:
                    pgn = CLEAN.sub(b' ', pgn)
                moves = tuple(SAN.findall(pgn[:160])[:7])
                if len(moves) < 6:
                    continue
                stats['six'] += 1
                stats['seven'] += int(len(moves) >= 7)
                w = accounts.setdefault(h[b'White'].lower(), len(accounts))
                b = accounts.setdefault(h[b'Black'].lower(), len(accounts))
                yield Game(month, h[b'UTCDate'] + h[b'UTCTime'], w, b, int(h[b'WhiteElo']),
                           int(h[b'BlackElo']), int(event[1] == b'Blitz'), h.get(b'TimeControl', b'?'),
                           moves[:6], moves[6] if len(moves) == 7 else b'',
                           tuple(SAN.findall(pgn[:180])[7:9]) if branch else ())
        if digest.read(1):
            raise OSError('incomplete compressed file')
        stats.update(bytes=digest.count, sha256=digest.hash.hexdigest())


def check_game(g):
    b = board(b' '.join(g.path).decode())
    if g.answer:
        assert b.san(b.parse_san(g.answer.decode())) == g.answer.decode()
    return b.fen()
