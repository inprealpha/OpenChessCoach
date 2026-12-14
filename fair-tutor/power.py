"""Exact binomial and anytime boundaries for the 1:1 randomized reference design."""
from math import ceil, log1p, sqrt
from statistics import NormalDist
import csv
import numpy as np
from policy import BET, BOUNDARY

CHECK = (8, 16, 32, 64, 128, 256, 512, 1024)
DELTAS = (0., .03, .05, .075, .10, .15, .20, .25, .30, .40)
Z = NormalDist().inv_cdf


def curves(delta, end=max(CHECK)):
    """d_t = +1 with probability (1+delta)/2. Returns exact probabilities."""
    p = .5 * (1 + delta)
    whole = alive = np.array([1.])
    plus = minus = 0.
    for n in range(1, end+1):
        whole = np.convolve(whole, [1-p, p])
        alive = np.convolve(alive, [1-p, p])
        k = np.arange(n+1)
        lp = k*log1p(BET)+(n-k)*log1p(-BET)
        lm = k*log1p(-BET)+(n-k)*log1p(BET)
        plus += alive[lp >= BOUNDARY].sum()
        minus += alive[lm >= BOUNDARY].sum()
        alive[(lp >= BOUNDARY) | (lm >= BOUNDARY)] = 0.
        if n in CHECK:
            assert abs(plus + minus + sum(alive) - 1.) < 1e-10
            sign = whole[2*k > n].sum() + .5*whole[2*k == n].sum()
            yield n, sign, plus, minus


def first_directional_n(delta, target=.8):
    """First odd N reaching a given directional success rate, with fair ties."""
    if delta <= 0 or target >= 1:
        return ''
    p = .5 * (1 + delta)
    chance, tie, m = p, 1., 0
    while chance < target:
        # Even 2m with a fair tie performs like 2m-1. Next gain comes from ties.
        m += 1
        tie *= (4-2/m)*p*(1-p)
        chance += tie*(p-.5)
    return 2*m+1


def main():
    with open('power.csv', 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['joint_hit_difference', 'offers', 'prob_prefer_correct_arm_at_n',
                    'prob_first_cross_positive_by_n', 'prob_first_cross_negative_by_n',
                    'approx_fixed_n80_two_sided_5pct', 'exact_n80_direction'])
        for delta in DELTAS:
            n80 = ceil(((Z(.975)+Z(.8)*sqrt(1-delta**2))/delta)**2) if delta else ''
            d80 = first_directional_n(delta)
            for n, sign, plus, minus in curves(delta):
                w.writerow([delta, n, *(round(x, 7) for x in (sign, plus, minus)), n80, d80])


if __name__ == '__main__':
    main()
