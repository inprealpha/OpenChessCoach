# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for the local count and continuation checks.
"""Check the exact-board rule, date split, paired intervals and move comparison."""
import unittest
from unittest.mock import patch

import numpy as np

from archive import Game, FOUR, TARGET, board
from assess import decision_metrics
import fresh
from inference import interval
from memory_rule import predict
import nearby
import validate


def game(w, b, route_no, answer, month=2, we=1500):
    return Game(month, str(month).encode(), w, b, we, 1510, w % 2, b'300+0',
                tuple(FOUR[route_no - 1].encode().split()), answer.encode())


class TestStudy(unittest.TestCase):
    def setUp(self):
        self.games = [game(1, 2, 1, 'Nxe5'), game(1, 2, 2, 'Nxe5'), game(2, 1, 2, 'd3'),
                      game(1, 3, 3, 'O-O'), game(7, 8, 4, 'd3'), game(2, 8, 1, 'd3'),
                      game(2, 8, 1, 'Nc3'), game(8, 9, 3, 'O-O')]

    def test_crossed_covariance(self):
        # Directly enumerate every ordered pair with one or two shared accounts.
        edges = [{g.white, g.black} for g in self.games]
        x = np.array([1., 2., .4, 5., .1, 4., 2., -2.])
        raw = x - x.mean()
        expected = sum(raw[i] * raw[j] for i, a in enumerate(edges)
                       for j, b in enumerate(edges) if a & b) / len(x)**2
        assert expected > 0
        scalar = interval(self.games, x.mean(), raw / len(x))
        self.assertAlmostEqual(scalar['ci95'][1], x.mean() + 1.959963984540054 * np.sqrt(expected))

    def test_standalone_forecast(self):
        legal = list(nearby.vocabulary(TARGET)[1].values())
        legal = [m.decode() for m in legal]
        public = {'O-O': 40, 'd3': 20, 'Nc3': 15, 'd4': 15, 'Nxe5': 10}
        self.assertEqual(len(legal), 33)
        p = predict(legal, public, {'Nxe5': 2, 'O-O': 1})
        self.assertAlmostEqual(p['Nxe5'], .4850263758818834)
        self.assertAlmostEqual(p['O-O'], .3508482791265342)
        self.assertEqual(list(p)[:2], ['Nxe5', 'O-O'])
        self.assertAlmostEqual(sum(p.values()), 1.)
        self.assertEqual(list(predict(legal, {}, {})), sorted(legal))
        for counts in ({'O-O': -1}, {'O-O': .25}, {'O-O': True}, {'e4': 1}):
            with self.assertRaises(ValueError):
                predict(legal, public, counts)
        for bad in ([], ['O-O', 'O-O']):
            with self.assertRaises(ValueError):
                predict(bad, {}, {})

    def test_validation_split(self):
        games = [game(1, 3, 1, 'Nxe5', 3), game(2, 4, 2, 'd3', 3), game(2, 3, 2, 'O-O', 3),
                 game(1, 4, 2, 'O-O', 4), game(2, 4, 2, 'd3', 4), game(5, 3, 2, 'd3', 4)]
        data = {TARGET: games}
        table, choices = validate.prepare(data, (3, 4))
        metrics = decision_metrics(table)
        count, n, new, changed = validate.verify_rule(data, table, metrics, (3, 4))
        self.assertEqual(count, 3)
        self.assertEqual(list(n), [1, 2, 0])
        self.assertEqual(list(new), [True, False, False])
        self.assertEqual(list(changed), [True, False, False])

        report = validate.evaluate(data, [], (3, 4))
        self.assertEqual(report['results']['first']['n'], 3)
        self.assertEqual(report['results']['first_none']['copy']['common']['n'], 0)
        self.assertEqual(report['results']['first_several']['copy']['latest']['hits'], 0)
        self.assertEqual(report['results']['new_opponent']['n'], 1)
        self.assertEqual(report['results']['different_orders']['n'], 1)

    def test_count_updates(self):
        full = np.array([4, 6])
        actions = {b'Nxe5': 0, b'd3': 1}
        prior = [game(1, 2, 2, 'Nxe5', 1), game(1, 3, 1, 'd3', 1)]
        estimates, copies = validate.forecast(full, actions, prior)
        self.assertEqual(copies, [1, 0])
        np.testing.assert_allclose(estimates.sum(axis=1), 1)
        np.testing.assert_allclose(estimates[0], np.array([4.1, 6.1]) / 10.2)
        u = validate.PRIOR_STRENGTH
        expected = (np.array([3.1, 5.1]) / 8.2 * u + 1) / (u + 2)
        np.testing.assert_allclose(estimates[1], expected)
        none, copies = validate.forecast(full, actions, [])
        np.testing.assert_allclose(none[0], none[1])
        self.assertEqual(copies, [None, None])

    def test_filter_and_hash(self):
        path = tuple(FOUR[0].replace('Nf6', 'Nc6').encode().split())

        def fake(month, accounts, info, local):
            info['sha256'] = fresh.DIGESTS[month - 1]
            yield game(1, 3, 2, 'Nxe5', 1)
            yield game(2, 4, 1, 'O-O', 1)._replace(path=path)
            yield game(5, 6, 2, 'Ke7', 1)
            yield game(7, 8, 1, '', 1)
        with patch('archive.read_month', side_effect=fake):
            info, pool = fresh.monthly(1, {}, {TARGET}, None)
        self.assertEqual(info['invalid'], 1)
        self.assertEqual([g.answer for g in pool[TARGET]], [b'Nxe5', b''])
        self.assertEqual(len(pool), 1)

        def bad(month, accounts, info, local):
            info['sha256'] = 'wrong'
            return []
        with patch('archive.read_month', side_effect=bad):
            with self.assertRaises(OSError):
                fresh.monthly(1, {}, {TARGET}, None)

    def test_retrieving_a_nearby_answer(self):
        # Different Black reply, same five plies. Both moves are legal on both boards.
        reply = FOUR[0].replace('Nf6', 'Nc6')
        path = tuple(reply.encode().split())
        earlier = [game(1, 3, 2, 'Nxe5'), game(2, 3, 2, 'd3')]
        neighbor = [game(1, 4, 1, 'd3', 3)._replace(path=path),
                    game(2, 4, 1, 'Nxe5', 3)._replace(path=path)]
        current = [game(1, 5, 1, 'Nxe5', 7), game(2, 5, 1, 'd3', 7)]
        support = {TARGET: earlier + current, board(reply).fen(): neighbor}
        counts, pool = nearby.collect(support, prior_end=6)
        self.assertEqual(counts['usable'], 2)
        self.assertTrue(all(r.start_newer and r.conflict and r.same_san for r in pool))
        self.assertEqual(nearby.evaluate(pool)['difference']['estimate'], 1)


if __name__ == '__main__':
    unittest.main()
