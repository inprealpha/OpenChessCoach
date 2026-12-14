"""Run with python3 test.py. Uses only small synthetic trajectories."""
from dataclasses import asdict
from itertools import product
from math import isclose, log, comb
from random import Random
import unittest
from policy import Tutor, MIN_OFFERS, GATE, RHO, BET, BOUNDARY
from power import curves, first_directional_n
from simulate import simulate


class TestTutor(unittest.TestCase):
    def test_pending(self):
        m = Tutor()
        self.assertEqual(m.offer(.2, 7), 1)
        self.assertFalse(m.resolve(6))
        with self.assertRaises(ValueError):
            m.offer(.4, 8)
        m = Tutor(**asdict(m))  # offline save and restore
        self.assertTrue(m.resolve(7, True))  # late answer must not count
        self.assertEqual((m.n, m.recent), (1, -1))
        with self.assertRaises(ValueError):
            m.resolve(8, False)
        m.paused = True
        self.assertEqual(m.probability(), 0)
        with self.assertRaises(ValueError):
            m.offer(.9, 15)

    def test_adverse(self):
        m = Tutor()
        m.offer(.8, 7)
        self.assertTrue(m.resolve(4, skipped=True))
        self.assertEqual((m.offered, m.timely), ([1, 0], [0, 0]))
        while not m.paused and m.n < 60:
            m.offer(.01, 7)
            m.resolve(1, False)
        self.assertTrue(m.paused and m.crossed_against)

    def test_identity(self):
        for p, y0, y1 in product((.25, .5, .75), (0, 1), (0, 1)):
            d = (1-p)*2*(-p)*(2*y0-1) + p*2*(1-p)*(2*y1-1)
            self.assertTrue(isclose(d, 4*p*(1-p)*(y1-y0)))

    def test_scalar_vs_formula(self):
        rand, m, z, e = Random(437), Tutor(), 0., 1.
        for i in range(200):
            p = .5 if i < MIN_OFFERS or abs(z) < GATE else (.75 if z > 0 else .25)
            self.assertEqual(m.probability(), p)
            a, h = m.offer(rand.random(), 7), rand.random() < .5
            m.resolve(4, h)
            d = 2*(a-p)*(2*h-1)
            z, e = RHO*z+d, e*(1+BET*d)
            self.assertAlmostEqual(m.recent, z)
            self.assertAlmostEqual(m.log_for, log(e))

    def test_reverse(self):
        m = Tutor()
        for _ in range(50):
            m.resolve(1, m.offer(.5, 7) == 1)
        self.assertTrue(m.crossed_for)
        self.assertGreater(m.log_for, BOUNDARY)
        self.assertEqual(m.probability(), .75)
        for _ in range(50):
            if m.paused:
                break
            m.resolve(1, m.offer(.1, 7) == 0)
        self.assertIn(m.probability(), (0., .25))
        self.assertTrue(m.crossed_for)  # past evidence is distinct from live policy

    def test_power(self):
        for _, sign, plus, minus in curves(0.):
            self.assertAlmostEqual(sign, .5)
            self.assertLessEqual(plus+minus, .05)
        self.assertAlmostEqual(list(curves(.2, 16))[-1][1], .7868968, places=6)

    def test_direction(self):
        for delta in (.03, .05, .10, .20, .30):
            p = .5*(1+delta)
            n = first_directional_n(delta)
            def exact(size):
                return sum(comb(size,k)*p**k*(1-p)**(size-k)
                           for k in range(size//2+1, size+1))
            self.assertLess(exact(n-2), .8)
            self.assertGreaterEqual(exact(n), .8)

    def test_no_effect(self):
        rows, _ = simulate('null', 128, 123)
        self.assertTrue(all(r['gain_vs_line_100'] == r['regret_per_100'] == 0
                            for r in rows))


if __name__ == '__main__':
    unittest.main()
