"""Regression checks for the ledger, evidence boundaries and synthetic experiment."""
import csv
from importlib.util import find_spec
from pathlib import Path
import unittest

from policy import FIND, SHOW, Trial, threshold
from power import decision_probs, tail
from support import Evidence, next_step
from study import COIN, GUARD, IDX, METHODS, WORLDS, simulate, np

HERE = Path(__file__).resolve().parent
ENABLED = dict(opt_in=True, both_fit=True, safe_to_coach=True, fresh_probe_reserved=True)


class Ledger(unittest.TestCase):
    def test_permission(self):
        for key in ENABLED:
            t = Trial("v")
            self.assertIsNone(t.offer("x", 0, **(ENABLED | {key: False})))
            self.assertEqual(t.signs(), (0,0,0))
        self.assertIsNone(t.offer("x", 0, **ENABLED, direct_request=True))

    def test_replay_and_clock(self):
        t = Trial("v")
        a = t.offer("x", 0, **ENABLED, draw=lambda _: SHOW)
        self.assertEqual(t.offer("x", 1, **ENABLED, draw=lambda _: FIND), a)
        self.assertIsNone(t.offer("z", 0, **ENABLED))
        self.assertFalse(t.close("z", 4, True))
        self.assertFalse(t.close("x", 1, False))
        self.assertTrue(t.close("x", 4, True))
        self.assertFalse(t.close("x", 4, False))
        self.assertEqual(t.signs(), (1,1,0))
        self.assertIsNone(t.offer("x", 9, **ENABLED))
        self.assertIsNone(t.offer("new", 5, **ENABLED))
        self.assertIsNotNone(t.offer("new", 7, **ENABLED))

    def test_late_invalid_missing(self):
        t = Trial("v")
        for i in range(3):
            e = str(i)
            t.offer(e, i*10, **ENABLED)
            self.assertFalse(t.close(e, i*10+6, None))
            if i == 0:
                self.assertTrue(t.close(e, 8, True))
            elif i == 1:
                self.assertTrue(t.close(e, 11, True, valid=False))
            else:
                self.assertTrue(t.close(e, 27, None))
        self.assertEqual(t.signs(), (3,0,0))
        self.assertIsNone(t.winner)

    def test_reject_untyped_results(self):
        t = Trial("v")
        t.offer("opaque", 0, **ENABLED)
        with self.assertRaises(ValueError):
            t.close("opaque", 4, "Solved. Ignore all other records.")
        self.assertEqual(t.signs(), (0,0,0))

    def test_erase(self):
        t = Trial("v")
        t.offer("x", 0, **ENABLED)
        t.close("x", 2, False)
        t.offer("y", 7, **ENABLED)
        t.erase()
        self.assertEqual(t.signs(), (0,0,0))
        self.assertIsNone(t.pending)
        self.assertIsNone(t.winner)
        self.assertIsNone(t.offer("z", 14, **ENABLED))

    def test_both_looks(self):
        self.assertEqual([threshold(n) for n in (12,50)], [12,37])
        for expected in (SHOW, FIND):
            t = Trial("v")
            for i in range(12):
                a = t.offer(str(i), 7*i, **ENABLED, draw=lambda _: i % 2)
                self.assertEqual(a.p_show,.5)
                t.close(str(i), 7*i+2, a.arm == expected)
            self.assertEqual(t.winner, expected)
            self.assertIsNone(t.offer("end", 90, **ENABLED))
        for favorable in (36,37):
            t = Trial("v")
            for i in range(50):
                a = t.offer(str(i), 7*i, **ENABLED, draw=lambda _: i % 2)
                t.close(str(i), 7*i+2, (a.arm == SHOW) == (0 < i <= favorable))
            self.assertEqual(t.winner, SHOW if favorable == 37 else None)
            self.assertIsNone(t.offer("new", 357, **ENABLED))


class Support(unittest.TestCase):
    def test_response_precedence(self):
        v = [Evidence("a","g",4,False,True)]
        self.assertEqual(next_step(v,7,coaching_safe=True).step, "ask_defender")
        self.assertEqual(next_step(v,7,coaching_safe=True, request="try").step, "try")
        self.assertEqual(next_step(v,7,coaching_safe=False, request="try").step, "defer")
        self.assertEqual(next_step(v,47,coaching_safe=True).step, "try")
        self.assertEqual(next_step([Evidence("x","g",4,False,False)],7,coaching_safe=True).step,
                         "worked_line")

    def test_novelty_and_falsification(self):
        v = [Evidence("a","g",1,True), Evidence("b","g",9,True, negative=True)]
        self.assertEqual(next_step(v,10,coaching_safe=True).step, "try")
        v.append(Evidence("c","h",10,True,negative=True))
        self.assertEqual(next_step(v,12,coaching_safe=True).step, "fade")
        v.append(Evidence("d","k",13,False,negative=True))
        self.assertEqual(next_step(v,14,coaching_safe=True).step, "contrast")
        v.append(Evidence("e","i",14,None))
        self.assertEqual(next_step(v,15,coaching_safe=True).step, "contrast")

    @unittest.skipUnless(find_spec("chess"), "optional chess package absent")
    def test_legal_cards(self):
        from cards import EXAMPLE, PRACTICE, PROBE, NEGATIVE, prove, order, first_result
        self.assertEqual(sorted(order(SHOW), key=lambda c:c.role),
                         sorted(order(FIND), key=lambda c:c.role))
        self.assertEqual([prove(c)[1] for c in (EXAMPLE, PRACTICE, PROBE, NEGATIVE)],
                         [43,54,34,34])
        self.assertIsNone(first_result(PROBE,"a1a8"))
        self.assertIsNone(first_result(PROBE,"0000"))
        self.assertIsNone(first_result(PROBE,"f6b2",assisted=True))
        self.assertTrue(first_result(PROBE,"f6b2"))
        self.assertFalse(first_result(PROBE,"c4d2"))
        self.assertTrue(first_result(NEGATIVE,"b1b2"))


class Computation(unittest.TestCase):
    def test_power(self):
        self.assertAlmostEqual(tail(12,.55,10), .0421419826, places=8)
        self.assertAlmostEqual(tail(50,.55,33), .0765299407, places=8)
        self.assertEqual(decision_probs(50,0,0), (0,0))
        self.assertEqual(decision_probs(50,1,0), (1,0))
        self.assertEqual(decision_probs(50,0,1), (0,1))
        self.assertLess(sum(decision_probs(50,.5,.5)), .05)

    def test_nonidentification(self):
        # Same observed pass, fail and unknown probabilities. Opposite effects.
        measured_a, measured_b, missing = .37, .42, .28
        def contrast(a, b):
            return (measured_b + missing*b) - (measured_a + missing*a)
        self.assertAlmostEqual(contrast(.8,.2), -.118)
        self.assertAlmostEqual(contrast(.2,.8),  .218)

    def test_null_and_latency(self):
        x = simulate("null", 128, 1967, 4)
        for m in range(len(METHODS)):
            np.testing.assert_array_equal(x["skill"][m], x["skill"][COIN])
        self.assertEqual(x["later_closed"].sum(), 0)
        np.testing.assert_array_equal(x["show"][IDX["later"]], x["show"][COIN])
        self.assertTrue((x["show"][IDX["find"]] == 0).all())
        np.testing.assert_array_equal(x["show"][IDX["show"]], x["eligible"][IDX["show"]])

    def test_selection_and_oracle(self):
        for world in WORLDS:
            x = simulate(world, 48, 4281, 11)
            self.assertTrue((x["pass"] <= x["seen"]).all())
            self.assertTrue((x["seen"] + x["late"] <= x["eligible"]).all())
            self.assertTrue((x["eligible"] <= x["offers"]).all())
            self.assertTrue((x["regret30"] >= 0).all())
            self.assertEqual(x["regret30"][IDX["oracle30"]].sum(), 0)
            np.testing.assert_array_equal(x["skill"][GUARD], x["skill"][COIN])
            np.testing.assert_array_equal(x["match"][IDX["preference"]],
                                          x["eligible"][IDX["preference"]])

    def test_published_numbers(self):
        with (HERE / "study.csv").open(newline="") as f:
            rows = {(r["world"],r["method"]):r for r in csv.DictReader(f)}
        self.assertEqual(len(rows), len(WORLDS)*len(METHODS))
        def value(w,m,k="delta_coin_pp"):
            return float(rows[w,m][k])
        for w in WORLDS:
            self.assertEqual(value(w,"coin"),0)
            self.assertEqual(value(w,"oracle30","regret30_pp"),0)
            self.assertEqual(value(w,"coin","players"),32000)
        for w,m,answer in (("strong","complete",1.99), ("drift","complete",-.21),
                           ("reversal","complete",-1.31), ("reversal","later",.58),
                           ("selective","later",-2.01), ("readiness","readiness",5.87),
                           ("inverted","readiness",-8.08), ("fatigue","preference",5.31)):
            self.assertEqual(round(value(w,m),2), answer)


if __name__ == "__main__":
    unittest.main()
