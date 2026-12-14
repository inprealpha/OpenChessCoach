"""Synthetic longitudinal stress tests, using coupled per-person random draws.

Run from this directory with Python 3.11+ and NumPy. No services or real games.
Each row in the outputs is a policy evaluated within one constructed world.
"""
import os
for thread_var in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS",
                   "VECLIB_MAXIMUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ[thread_var] = "1"

import argparse
import csv
from pathlib import Path
from time import monotonic
import numpy as np
from policy import LOOKS, threshold

WEEKS = 104
TOPICS = 5
WORLDS = ("null", "weak", "global", "strong", "readiness", "drift",
          "selective", "reversal", "fatigue", "inverted", "sparse")
METHODS = ("find", "show", "coin", "preference", "readiness", "immediate",
           "complete", "games", "matched", "soft", "guarded", "oracle30", "later")
SEEDS = (15803, 21101, 31627, 53003, 67003, 77527, 84407, 94649)
SIZES = (3, 12, 50)
IDX = {m: i for i, m in enumerate(METHODS)}
COIN = IDX["coin"]
GUARD = IDX["guarded"]


def clip(p):
    return np.clip(p, .015, .985)


def greedy(scores):
    """20% exploration. The other 80% uses the larger smoothed success rate."""
    wins, counts = scores
    mean = (1 + wins) / (2 + counts)
    return .5 + .4 * np.sign(mean[1] - mean[0])


def simulate(world, n, seed, weeks=WEEKS):
    """Rows are policies, columns are the same original players in every row."""
    assert world in WORLDS
    rng = np.random.default_rng(seed)
    normal = lambda: rng.standard_normal(n)
    uniform = lambda: rng.random(n)
    # Separate stream for assignment. Common coins across policies reduce noise.
    coins = np.random.default_rng([seed, 91761])
    long_rng = np.random.default_rng([seed, 61057])
    # Calendar-delayed records contain the original topic, order and eligibility.
    # No future result can reach the policy prematurely.
    queue = []
    later_stats = np.zeros((2, 2, n))
    later_closed = 0
    later_offers = 0
    later_seen = 0
    col = np.arange(n)
    k = len(METHODS)
    shape = (k, n)
    zero = lambda: np.zeros(shape)
    base = np.clip(.31 + .105 * normal() + .095 * rng.standard_normal((TOPICS, n)),
                   .08, .70)
    memory = np.broadcast_to(base, (k, TOPICS, n)).copy()
    h = rng.uniform(28., 84., size=n)
    if world == "sparse":
        h *= .5
    decay = .5**(7/h)
    motivation = np.clip(normal(), -2., 2.)
    profile = np.where(uniform() < .5, 1., -1.)
    magnitude = rng.uniform(.65, 1.35, size=n)
    # A soft stated preference. A hard request, sampled separately, always wins.
    agreement = .85 if world == "fatigue" else (.60 if world in ("weak", "strong", "drift") else .50)
    prefer = (profile == 1) == (uniform() < agreement)
    switch_week = rng.integers(34, 59, n)
    base_gain = rng.uniform(.205, .275, size=n)
    active = np.ones(shape, dtype=bool)
    accum = {key: zero() for key in (
        "skill", "tail", "offers", "eligible", "show", "match", "pass", "seen",
        "late", "latent", "first", "games", "game_pass", "game_true", "game_chances",
        "regret30", "passes", "early_gap", "best_gap",
        "seen26", "seen52", "eligible26", "eligible52")}
    scores = {name: np.zeros((2, 2, n)) for name in ("immediate", "complete", "games")}
    # Readiness-matched pairs. First order randomized, second opposite.
    # -1 means no first member and outcome -1 means missing.
    held_arm = np.full((2, n), -1, dtype=int)
    held_y = np.full((2, n), -1, dtype=int)
    pairs = np.zeros(n, int)
    pair_vote = np.zeros(n, int)
    # Centered assignment score and count by context, with weekly discount.
    soft_score = np.zeros((2, n))
    soft_count = np.zeros((2, n))
    # Precommitted trial. After the final look, undecided continues with a
    # neutral random rotation in this simulation, without any more testing.
    signs = np.zeros((2, n), int)
    winner = np.full(n, -1, int)
    ntrial = np.zeros(n, int)
    cuts = {l: threshold(l) for l in LOOKS}
    for t in range(weeks):
        # One alternative observes after four weeks, before this week's
        # assignment, on the original topic. Other training can intervene.
        if len(queue) == 4:
            j = IDX["later"]
            prior_topic, a, was_eligible = queue.pop(0)
            q28 = memory[j, prior_topic, col] + .085*long_rng.standard_normal(n)
            ok28 = long_rng.random(n) < clip(q28)
            pr28 = .60 + .08*motivation
            if world == "selective":
                pr28 = np.where(a == 1, np.where(ok28, .91, .17),
                                np.where(ok28, .59, .84))
            if world == "fatigue":
                pr28 = .48 + .08*motivation + .26*(a == prefer)
            if world == "sparse":
                pr28 = .33 + .06*motivation
            valid28 = was_eligible & active[j] & (long_rng.random(n) < pr28)
            later_stats[0, a, col] += valid28 & ok28
            later_stats[1, a, col] += valid28
            later_closed += np.sum(was_eligible)
            later_seen += np.sum(valid28)
        # Common exogenous week draws across all methods, including dropouts.
        skill = rng.integers(TOPICS, size=n)
        m = memory[:, skill, col]
        b = base[skill, col]
        attendance_p = .24 + .075*motivation if world == "sparse" else .75 + .08*motivation
        attendance = active & (uniform() < attendance_p)
        hard = uniform() < .15
        eligible = attendance & ~hard
        difficulty = .095 * normal()
        ready = uniform() < clip(m + difficulty)
        delay = rng.integers(2, 7, size=n)
        # d is the boost in remaining headroom converted by SHOW versus FIND.
        # All gains stay positive. Effects below are synthetic and not estimates.
        d = 0.
        if world in ("weak", "fatigue", "sparse"):
            d = .085 * profile * magnitude
        elif world == "global":
            d = .10 * magnitude
        elif world in ("strong", "drift"):
            d = .32 * profile * magnitude
            if world == "drift":
                d = d * np.where(t < switch_week, 1., -1.)
        elif world in ("readiness", "inverted"):
            direction = 1 if world == "readiness" else -1
            d = direction*.34 * (1 - 2*ready.astype(float)) + .045 * profile
        elif world == "selective":
            d = -.12 + .03 * profile
        elif world == "reversal":
            d = -.22 * magnitude
        gain_show = np.clip(base_gain + .5*d, .015, .60)
        gain_find = np.clip(base_gain - .5*d, .015, .60)
        gap = (gain_show - gain_find) * (1-m)
        gap30 = gap * .5**(30/h)
        p = np.full(shape, .5)
        p[IDX["find"]] = 0.
        p[IDX["show"]] = 1.
        p[IDX["preference"]] = prefer
        p[IDX["readiness"]] = ~ready[IDX["readiness"]]
        p[IDX["later"]] = greedy(later_stats)
        for name, hist in scores.items():
            p[IDX[name]] = greedy(hist)
        j = IDX["matched"]
        c = ready[j].astype(int)
        slot = held_arm[c, col]
        p[j] = np.where(pairs >= 10, .5 + .5*np.sign(pair_vote),
                        np.where(slot == -1, .5, 1-slot))
        j = IDX["soft"]
        c = ready[j].astype(int)
        soft_count *= .96
        soft_score *= .96
        estimate = soft_score[c, col] / (12 + soft_count[c, col])
        p[j] = .5 + .20*np.tanh(estimate/.08)
        p[GUARD] = np.where(winner < 0, .5, winner)
        p[IDX["oracle30"]] = .5 + .5*np.sign(gap30[IDX["oracle30"]])
        show = np.where(hard, prefer, coins.random(n) < p)
        assert not np.any((show != prefer) & hard)
        j = IDX["later"]
        queue.append((skill, show[j].astype(int), eligible[j].copy()))
        later_offers += np.sum(eligible[j])
        match = show == prefer
        gain = np.where(show, gain_show, gain_find)
        post = m + (1-m)*gain
        first = uniform() < clip(m + difficulty + .10 + .22*show)
        # The follow-up closes before any subsequent comparison.
        easy = .085 * normal()
        residual = .24 if world == "reversal" else 0.
        delay_discount = .5**(delay/h)
        qn = b + (post-b) * delay_discount + easy + residual*(show-.5)
        q = clip(qn)
        early_diff = gap*delay_discount + residual
        true_early_diff = clip(qn + (~show)*early_diff) - clip(qn - show*early_diff)
        latent = uniform() < q
        ret = .72 + .08*motivation
        if world == "selective":
            ret = np.where(show, np.where(latent, .97, .23),
                           np.where(latent, .65, .90))
        if world == "fatigue":
            ret = .60 + .08*motivation + .26*match
        if world == "sparse":
            ret = .45 + .06*motivation
        seen = uniform() < ret
        late = (~seen) & (uniform() < .40)
        z = seen & latent
        # Sparse same-family natural game, collected before the next offer.
        chance = uniform() < .18
        game = uniform() < clip(b + (post-b)*decay + .12*normal())
        imported = chance & (uniform() < clip(.26 + .08*motivation + .30*(~game) + .06*match))
        dropout = .0045
        if world == "selective":
            dropout = .003 + .013*show
        if world == "fatigue":
            dropout = .002 + .021*(~match)
        if world == "sparse":
            dropout = .02
        leaving = attendance & (uniform() < dropout)
        active &= ~leaving
        # Update only the feedback each candidate policy is allowed to see.
        for name, result, reported in (("immediate", first, eligible),
                                        ("complete", latent, seen & eligible),
                                        ("games", game, imported & eligible)):
            j = IDX[name]
            a = show[j].astype(int)
            valid = reported[j]
            scores[name][0, a, col] += valid & result[j]
            scores[name][1, a, col] += valid
        j = IDX["matched"]
        c = ready[j].astype(int)
        open_pair = (pairs < 10) & eligible[j]
        old = held_y[c, col]
        first_leg = open_pair & (slot < 0)
        second_leg = open_pair & (slot >= 0)
        both = second_leg & (old >= 0) & seen[j]
        vote = (latent[j].astype(int)-old) * (2*show[j].astype(int)-1)
        pair_vote += both * vote
        pairs += second_leg
        held_arm[c, col] = np.where(first_leg, show[j].astype(int),
                                    np.where(second_leg, -1, slot))
        held_y[c, col] = np.where(first_leg, np.where(seen[j], latent[j], -1), old)
        j = IDX["soft"]
        c = ready[j].astype(int)
        weight = (show[j] - p[j]) / (p[j]*(1-p[j]))
        soft_count[c, col] += eligible[j]
        soft_score[c, col] += eligible[j] * weight * (z[j] - .45)
        j = GUARD
        included = eligible[j] & (winner < 0) & (ntrial < max(LOOKS))
        sw = seen[j] & (show[j] == latent[j])
        fw = seen[j] & (show[j] != latent[j])
        signs[1] += included & sw
        signs[0] += included & fw
        ntrial += included
        for l, cut in cuts.items():
            now = included & (ntrial == l)
            winner[now & (signs[1] >= cut)] = 1
            winner[now & (signs[0] >= cut)] = 0
        # Keep all initial learners in the skill and survival denominators.
        # After quitting no more coaching is provided and old gains still decay.
        memory[:, skill, col] = np.where(attendance, post, m)
        memory -= base
        memory *= decay
        skill_gain = np.mean(memory, axis=1)
        memory += base
        accum["skill"] += skill_gain
        if t >= weeks//2:
            accum["tail"] += skill_gain
        accum["offers"] += attendance
        accum["passes"] += attendance & z
        accum["eligible"] += eligible
        for key, val in (("show", show), ("match", match), ("pass", z),
                         ("seen", seen), ("late", late), ("latent", latent),
                         ("first", first), ("games", imported),
                         ("game_pass", imported & game), ("game_true", chance & game),
                         ("game_chances", chance)):
            accum[key] += eligible & val
        accum["regret30"] += eligible * np.where(show, np.maximum(-gap30, 0),
                                                np.maximum(gap30, 0))
        accum["early_gap"] += eligible * true_early_diff
        accum["best_gap"] += eligible * np.abs(gap30)
        if t < 52:
            accum["eligible52"] += eligible
            accum["seen52"] += eligible & seen
            if t < 26:
                accum["eligible26"] += eligible
                accum["seen26"] += eligible & seen
    accum["skill"] *= 100/weeks
    accum["tail"] *= 100/(weeks-weeks//2)
    accum["retained"] = active.astype(float)
    assert later_seen <= later_closed <= later_offers
    assert later_seen == np.sum(later_stats[1])
    for key, total in (("later_closed", later_closed), ("later_seen", later_seen)):
        accum[key] = zero()
        accum[key][IDX["later"], 0] = total
    accum["recommend"] = zero()
    accum["recommend"][GUARD] = (winner >= 0)
    return accum


def summarize(world, n, seeds, weeks=WEEKS):
    num = len(seeds)*n
    totals = None
    diffs = []
    d2 = np.zeros(len(METHODS))
    for seed in seeds:
        res = simulate(world, n, seed, weeks)
        diff = res["skill"] - res["skill"][COIN]
        d2 += np.sum(diff**2, axis=1)
        diffs.append(np.mean(diff, axis=1))
        for l in SIZES:
            res["at" + str(l)] = res["eligible"] >= l
            res["returned" + str(l)] = res["seen"] >= l
        if totals is None:
            totals = {k: np.zeros(len(METHODS)) for k in res}
        for k, v in res.items():
            totals[k] += np.sum(v, axis=1)
    delta = np.mean(diffs, axis=0)
    se = np.sqrt(np.maximum(0., (d2/num - delta**2)/(num-1)))
    rows = []
    for j, name in enumerate(METHODS):
        r = {k: v[j] for k, v in totals.items()}
        def pct(key, divisor="eligible"):
            return 100*r[key]/max(1, r[divisor])
        row = dict(world=world, method=name, players=num, weeks=weeks,
            mean_skill_pp=r["skill"]/num, delta_coin_pp=delta[j],
            se_delta_pp=se[j], min_seed_delta_pp=np.min(diffs, axis=0)[j],
            max_seed_delta_pp=np.max(diffs, axis=0)[j], later_skill_pp=r["tail"]/num,
            retained_pct=100*r["retained"]/num, offers=r["offers"]/num,
            eligible=r["eligible"]/num, show_pct=pct("show"), pref_match_pct=pct("match"),
            early_observed_pct=pct("pass","seen"), early_all_pct=pct("latent"),
            joint_pct=pct("pass"), returned_pct=pct("seen"), late_pct=pct("late"),
            immediate_pct=pct("first"), game_chances=r["game_chances"]/num,
            game_reports=r["games"]/num, game_reported_pct=pct("game_pass","games"),
            game_all_pct=pct("game_true","game_chances"),
            regret30_pp=pct("regret30"), signed_early_gap_pp=pct("early_gap"),
            absolute_gap30_pp=pct("best_gap"), passes_per_player=r["passes"]/num,
            n3_pct=100*r["at3"]/num,n12_pct=100*r["at12"]/num,n50_pct=100*r["at50"]/num,
            recommend_pct=100*r["recommend"]/num if j == GUARD else "",
            seen3_pct=100*r["returned3"]/num, seen12_pct=100*r["returned12"]/num,
            seen50_pct=100*r["returned50"]/num, n26=r["eligible26"]/num,
            n52=r["eligible52"]/num, seen26=r["seen26"]/num, seen52=r["seen52"]/num,
            seen104=r["seen"]/num,
            later_seen=r["later_seen"]/num if name=="later" else "",
            later_closed=r["later_closed"]/num if name=="later" else "")
        rows.append({k: round(float(v),6) if isinstance(v,(float,np.floating)) else v
                     for k,v in row.items()})
    return rows


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--players", type=int, default=4000, help="per seed per world")
    p.add_argument("--seeds", nargs="+", type=int, default=SEEDS)
    p.add_argument("--weeks", type=int, default=WEEKS)
    p.add_argument("--worlds", nargs="+", choices=WORLDS, default=WORLDS)
    p.add_argument("--output", type=Path, default=Path("study.csv"))
    opts = p.parse_args()
    if opts.players < 2 or opts.weeks < 1 or len(set(opts.seeds)) != len(opts.seeds):
        p.error("need >=2 players, >=1 week, distinct seeds")
    start = monotonic()
    with opts.output.open("w", newline="", encoding="utf8") as f:
        writer = None
        for world in opts.worlds:
            rows = summarize(world, opts.players, opts.seeds, opts.weeks)
            if writer is None:
                writer = csv.DictWriter(f, fieldnames=rows[0].keys())
                writer.writeheader()
            writer.writerows(rows)
            f.flush()
            print(f"{world:12} {monotonic()-start:6.1f}s", flush=True)

if __name__ == "__main__":
    main()
