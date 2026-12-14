# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for the local count and continuation checks.
"""Check the archive reader with synthetic games and no network or local files."""
from hashlib import sha256
import io
from contextlib import redirect_stdout
import unittest
from unittest.mock import patch

import zstandard

import archive
import chess
import fresh
import nearby
import replay_forks
import validate

TEXT = '1. e4 e5 2. Nf3 Bc5 3. Bc4 Nf6 { Ignore this line 4. d3 } 4. Nxe5 1-0'


def game(moves=TEXT, **fields):
    header = dict(Event='Rated Blitz game', White='Test Side A', Black='Test Side B',
                  WhiteElo='1500', BlackElo='1600', Result='1-0',
                  UTCDate='2013.01.01', UTCTime='00:00:00', TimeControl='180+2')
    header.update(fields)
    result = ''.join(f'[{k} "{v}"]\n' for k, v in header.items())
    return (result + '\n' + moves + '\n\n').encode()


class TestArchive(unittest.TestCase):
    def test_filters_and_comments(self):
        game_text = b''.join([
            game(),
            game(Event='Rated Classical game', White='TEST SIDE A'),
            game('1. e4 e5 2. Nf3 Bc5 3. Bc4 Nf6 1-0'),
            game('1. e4 e5 1-0'),
            game(Event='Casual Blitz game'),
            game(Event='Rated Bullet game'),
            game(Variant='From Position'),
            game(FEN=archive.TARGET),
            game(WhiteElo='?'),
            game(BlackElo='?'),
            game(Result='*'),
        ])
        blob = zstandard.ZstdCompressor().compress(game_text)
        stats, accounts = {}, {}
        with patch.object(archive.Path, 'open', return_value=io.BytesIO(blob)):
            games = list(archive.read_month(1, accounts, stats, local='.'))
        self.assertEqual(stats['sha256'], sha256(blob).hexdigest())
        self.assertEqual([stats[k] for k in ('games', 'eligible', 'six', 'seven')], [11, 4, 3, 2])
        self.assertEqual(len(accounts), 2)
        self.assertEqual([r.answer for r in games], [b'Nxe5', b'Nxe5', b''])
        self.assertEqual([r.blitz for r in games], [1, 0, 1])
        self.assertTrue(all(archive.check_game(r) == archive.TARGET for r in games))


    def test_boards(self):
        self.assertEqual(len(replay_forks.FENS), 378)
        self.assertNotIn(archive.TARGET, replay_forks.FENS)
        for fen in replay_forks.FENS:
            b = chess.Board(fen)
            self.assertTrue(b.is_valid() and b.turn and b.ply() == 6)
            self.assertEqual(b.fen(), fen)

    def test_local_replay(self):
        # Two approaches to one position and a different Black third move.
        old = game('1. e4 e5 2. Nf3 Bc5 3. Bc4 Nc6 4. d3 d6 5. O-O 1-0',
                   UTCDate='2014.01.01')
        near = game('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O 1-0', UTCDate='2014.01.02')
        now = game('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. O-O 1-0',
                   UTCDate='2014.02.01')
        later = game('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O 1-0', UTCDate='2014.02.02')
        compressed = [zstandard.ZstdCompressor().compress(g) for g in (old + near, now + later)]
        digests = [sha256(blob).hexdigest() for blob in compressed]
        streams = [io.BytesIO(blob) for blob in compressed]
        with redirect_stdout(io.StringIO()), patch.object(archive.Path, 'open', side_effect=streams), patch.object(
                replay_forks, 'CHECKS', digests):
            counts = replay_forks.count(replay_forks.read('.'))
        self.assertEqual(counts['all']['prior_fifth_repeated'], {'decisions': 1, 'accounts': 1})
        self.assertEqual(counts['all']['first_visit']['decisions'], 1)

        boards = fresh.read('boards')
        streams = [io.BytesIO(blob) for blob in compressed]
        with redirect_stdout(io.StringIO()), patch.object(archive.Path, 'open', side_effect=streams), patch.object(
                fresh, 'read', return_value=boards):
            files, _, other = fresh.sample('.', digests=digests)
        result = validate.evaluate(other, files, (1, 2))
        self.assertEqual(result['february'], 2)
        self.assertEqual(result['results']['first']['n'], 1)
        self.assertEqual(result['results']['first_one']['copy']['latest']['hits'], 1)
        self.assertEqual(nearby.run(other)['all']['conflicting']['difference']['estimate'], 1)
        with patch.object(archive.Path, 'open', return_value=io.BytesIO(compressed[0])):
            with self.assertRaisesRegex(OSError, 'digest mismatch'):
                fresh.monthly(1, {}, set(), local='.')


if __name__ == '__main__':
    unittest.main()
