"""Exact enumeration of a synthetic, single-learner teaching experiment.
Run with python3 compare.py. Requires Python 3.10+ and no installed packages.
No player data, engine scores or empirical estimates enter this model.
"""

from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache
from math import comb, isclose

PAIRS = 8
FOLLOW_UP = 8


@dataclass(frozen=True)
class Outcome:
    # One score per lesson. Pass requires BOTH a threat and a safe lookalike.
    pass_rate: float
    observe_pass: float = 1.0
    observe_fail: float = 1.0

    def masses(self):
        good = self.pass_rate * self.observe_pass
        bad = (1 - self.pass_rate) * self.observe_fail
        return {1: good, 0: bad, None: 1 - good - bad}


@dataclass(frozen=True)
class Scenario:
    name: str
    a: Outcome
    b: Outcome
    # In the change scenario the advantage reverses after calibration.
    follow_b: float | None = None

    @property
    def later_b(self):
        return self.b.pass_rate if self.follow_b is None else self.follow_b


SCENARIOS = (
    Scenario('B helps', Outcome(.55), Outcome(.70)),
    Scenario('Equal', Outcome(.55), Outcome(.55)),
    Scenario('B hurts', Outcome(.55), Outcome(.40)),
    Scenario('B failures hidden', Outcome(.55), Outcome(.40, 1, .25)),
    Scenario('Advantage flips', Outcome(.55), Outcome(.70), .40),
    Scenario('Half observed', Outcome(.55, .5, .5), Outcome(.70, .5, .5)),
)


def discordance(a, b, missing_bound=False):
    """Return probabilities of a B-only win and an A-only win per pair.

    By default a missing comparison contributes no evidence. Under the bound,
    evaluate every possible completion least favorable to a switch to B.
    The bound is an uncertainty check, never a recorded learner outcome.
    """
    wins, losses = 0.0, 0.0
    for x, px in a.masses().items():
        for y, py in b.masses().items():
            if not missing_bound and (x is None or y is None):
                continue
            u = 1 if x is None else x
            v = 0 if y is None else y
            wins += px * py * (v > u)
            losses += px * py * (u > v)
    return wins, losses


def counts(n, p_win, p_loss):
    """Exact mass for (B-only wins, A-only wins) over n independent pairs."""
    dist = {(0, 0): 1.0}
    for _ in range(n):
        more = defaultdict(float)
        for (w, l), prob in dist.items():
            more[(w + 1, l)] += prob * p_win
            more[(w, l + 1)] += prob * p_loss
            more[(w, l)] += prob * (1 - p_win - p_loss)
        dist = more
    assert isclose(sum(dist.values()), 1.0)
    return dist


@lru_cache(None)
def posterior(w, l, alpha=1, beta=1):
    """Pr(B takes over half of discordant pairs), given a Beta prior."""
    # P[Beta(a,b) > 0.5] = P[Binomial(a+b-1, 0.5) <= a-1].
    a, b = alpha + w, beta + l
    n = a + b - 1
    return sum(comb(n, k) for k in range(a)) / (2 ** n)


def exact_switch(w, l):
    """One prespecified one-sided paired sign test, with no early looks."""
    n = w + l
    return sum(comb(n, k) for k in range(w, n + 1)) / (2 ** n) <= .05


def switch_rate(a, b, pairs=PAIRS, rule=exact_switch, bound=False):
    distribution = counts(pairs, *discordance(a, b, bound))
    return sum(p for (w, l), p in distribution.items() if rule(w, l))


def rules(s):
    # Immediate completion deliberately favors the prompt, even when it harms
    # independent performance. This is a synthetic stress test.
    return {
        'Immediate majority': switch_rate(Outcome(.65), Outcome(.90), rule=lambda w, l: w > l),
        'Delayed majority': switch_rate(s.a, s.b, rule=lambda w, l: w > l),
        'Beta(1,1) > 90%': switch_rate(s.a, s.b, rule=lambda w, l: posterior(w, l) > .90),
        'Paired sign': switch_rate(s.a, s.b),
        'Bounded sign': switch_rate(s.a, s.b, bound=True),
    }


def gain(s, rate):
    # Expected additional passes vs A every time. Compare the same number of
    # opportunities. Calibration uses A and B equally regardless of evidence.
    calibration = PAIRS * (s.b.pass_rate - s.a.pass_rate)
    later = FOLLOW_UP * rate * (s.later_b - s.a.pass_rate)
    return calibration + later


def report():
    assert isclose(posterior(0, 0), .5)
    assert isclose(posterior(3, 0), .9375)
    assert not exact_switch(4, 0) and exact_switch(5, 0)
    assert switch_rate(Outcome(.5), Outcome(.5), pairs=4) == 0
    assert isclose(switch_rate(Outcome(0), Outcome(1)), 1.0)
    assert discordance(Outcome(0, 0, 0), Outcome(1, 0, 0), True) == (0, 1)
    print('SYNTHETIC EXPECTATIONS, exact enumeration. No human outcomes.')
    print(f'{PAIRS} pairs, then {FOLLOW_UP} lessons. Fixed A expects '
          f'{(2 * PAIRS + FOLLOW_UP) * .55:.2f} passes.')
    print('Each cell gives the switch probability and additional passes vs fixed A.')
    print(f'{"Scenario":<20}', *(f'{k:>20}' for k in rules(SCENARIOS[0])))
    for s in SCENARIOS:
        rates = rules(s)
        assert rates['Bounded sign'] <= rates['Paired sign'] + 1e-12
        if s.a.pass_rate == s.b.pass_rate:
            assert rates['Paired sign'] <= .05
        cells = [f'{p:7.2%} {gain(s, p):+6.3f}' for p in rates.values()]
        print(f'{s.name:<20}', *(f'{c:>20}' for c in cells))
    print()
    print('Equal mix of stable B helps and B hurts. Expected extra passes per learner.')
    good, bad = SCENARIOS[0], SCENARIOS[2]
    for name, p in rules(good).items():
        print(f'{name:>20} {(gain(good,p) + gain(bad,rules(bad)[name]))/2:+.4f}')
    print()
    print('Sensitivity to the fraction who benefit from B, per 24 lessons.')
    print('Fraction     Fixed A    Fixed B   Delayed majority     vs best fixed')
    benefit = gain(good, rules(good)['Delayed majority'])
    harm = gain(bad, rules(bad)['Delayed majority'])
    for share in [.4, .5, .6]:
        fixed_a = .55 * (2 * PAIRS + FOLLOW_UP)
        fixed_b = (share * .70 + (1 - share) * .40) * (2 * PAIRS + FOLLOW_UP)
        score = fixed_a + share * benefit + (1 - share) * harm
        print(f'{share:8.1%} {fixed_a:11.3f} {fixed_b:10.3f} {score:18.3f} '
              f'{score - max(fixed_a,fixed_b):+17.3f}')
    print()
    print('Prior sensitivity for three B-only wins and no A-only wins.')
    for a, b in [(1, 1), (4, 4), (2, 4)]:
        print(f'Beta({a},{b})  P(share > 1/2) = {posterior(3,0,a,b):.2%}')
    print()
    print('Paired sign switch probability at ONE prespecified look for each design.')
    print('Pairs   B helps      Equal    B hurts')
    for n in [4, 8, 16, 32, 64]:
        print(f'{n:5}', *(f'{switch_rate(s.a, s.b, n):10.3%}' for s in SCENARIOS[:3]))


if __name__ == '__main__':
    report()
