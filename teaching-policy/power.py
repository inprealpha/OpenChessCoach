"""Exact finite-sample sign probabilities for simple, explicitly idealized cases."""
import argparse
import csv
from math import comb, ceil
from pathlib import Path
from statistics import NormalDist
from policy import LOOKS, threshold


def mass(n, p, k):
    return comb(n, k) * p**k * (1-p)**(n-k)


def tail(n, p, k):
    return sum(mass(n, p, i) for i in range(max(0, k), n+1))


def decision_probs(n, p_good, p_bad):
    """By n=3,12,50, allowing for the 12-offer stop. Both directions matter."""
    if n < min(LOOKS):
        return 0., 0.
    first, last = sorted(LOOKS)
    c = threshold(first)
    good = tail(first, p_good, c)
    bad = tail(first, p_bad, c)
    if n < last:
        return good, bad
    # Enumerate the disjoint counts of favorable signs and unknown responses.
    q = max(0., 1-p_good-p_bad)
    for i in range(c):
        for j in range(min(c, first-i+1)):
            prob = (comb(first, i)*comb(first-i, j) * p_good**i *
                    p_bad**j * q**(first-i-j))
            good += prob * tail(last-first, p_good, threshold(last)-i)
            bad += prob * tail(last-first, p_bad, threshold(last)-j)
    return good, bad


def rows():
    for n in (3, 12, 50):
        critical = next((k for k in range(n+1) if tail(n,.5,k) <= .025), n+1)
        for d in (0., .05, .10, .20, .40, .60):
            # Fair assignment, i.i.d. outcomes, constant B-A difference d.
            # With complete outcome measurement, a favorable SHOW sign
            # has probability (1+d)/2. Treatment-independent missingness
            # at rate 1-r multiplies both directions' sign probabilities by r.
            p = (1+d)/2
            for coverage in (1., .90, .72):
                s, f = decision_probs(n, coverage*p, coverage*(1-p))
                yield dict(n=n, difference_pp=round(100*d), return_pct=round(100*coverage),
                     gate_wins_needed=threshold(n) if n in LOOKS else "",
                     recommend_show_pct=round(100*s,8), recommend_find_pct=round(100*f,8),
                     abstain_pct=round(100*(1-s-f),8),
                     ideal_single_look_cut=critical if critical<=n else "",
                     ideal_single_look_show_pct=round(100*tail(n,p,critical),8))


def sample_size(d):
    """Normal approximation for independent, equally sized arms near 50%."""
    return ceil(((NormalDist().inv_cdf(.975) + NormalDist().inv_cdf(.80))/d)**2)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, default=Path("power.csv"))
    dst = p.parse_args().output
    results = list(rows())
    with dst.open("w", newline="", encoding="utf8") as f:
        w = csv.DictWriter(f, fieldnames=results[0].keys())
        w.writeheader()
        w.writerows(results)
    for d in (.05, .10, .20):
        print(f"Rough independent observations to detect {d:.0%}: {sample_size(d)}")
