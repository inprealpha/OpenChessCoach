"""Synthetic N-of-1 stress tests. Python 3.10+, NumPy. No data or network."""
from argparse import ArgumentParser
from csv import DictWriter
from pathlib import Path
import numpy as np
from policy import GATE, MIN_OFFERS, RHO, BET, BOUNDARY

POLICIES = ('line', 'cue', 'coin', 'last4', 'pooled', 'observed', 'revision', 'tilt', 'cap', 'marker', 'oracle')
LINE, CUE, COIN, LAST, POOL, OBS, REV, TILT, CAP, MARK, ORACLE = range(len(POLICIES))
WORLDS = ('null', 'small', 'strong', 'reverse', 'stages', 'fade', 'delayed', 'harm', 'dropout', 'marker')
CHECKS = (16, 48, 96, 180)
FLIP = 96
clip = np.clip


def greedy(delta):
    # Break exact ties fairly. Ten percent exploration on the nonpreferred arm.
    return .5 + .4 * np.sign(delta)


def write_table(name, rows):
    with Path(name + '.csv').open('w', newline='') as f:
        w = DictWriter(f, list(rows[0]))
        w.writeheader()
        w.writerows({k: round(v, 6) if isinstance(v, float) else v
                     for k, v in row.items()} for row in rows)


def simulate(world, n, seed):
    rng = np.random.default_rng(seed)
    def draw():
        return rng.random(n)
    def z():
        return clip(rng.normal(size=n), -2, 2)
    # Latent skill, willingness, personal response, and onset of a skill jump.
    skill, drive = z(), z()
    sign = rng.permutation(np.where(np.arange(n) % 2, -1., 1.))
    onset = rng.integers(15, 96, n)
    r0 = clip(.74 + .08*drive + .075*skill, .39, .94)
    r1, quit0, quit1 = r0, .0007, .0007
    if world == 'dropout':
        # Extra work raises permanent abandonment and deters hard-day practice.
        quit1 = .009
    take_rate = clip(.83 + .05*drive - .04*skill, .6, .97)
    shape = (len(POLICIES), n)
    def zeros():
        return np.zeros(shape)
    alive = np.ones(shape, bool)
    first = np.broadcast_to(draw() < (.38+.095*skill), shape).copy()
    memory, p, count = zeros(), zeros(), zeros()
    joint, answered, ever_tilt, regret = (zeros() for _ in range(4))
    cues, hits = zeros(), zeros()
    net_revision, tilts, aligned, informative = (zeros() for _ in range(4))
    # Distinct state per policy. Rows in beta are control and offered cue.
    beta = np.ones((3, 2, 2, n))  # pooled, observed, revision x arm x failure/success
    ring = np.zeros((4, n))
    last_count = np.zeros(n, int)
    recent, lplus, lminus = (np.zeros(n) for _ in range(3))
    cap = np.zeros(n)
    cross_p, cross_m = np.zeros(n, bool), np.zeros(n, bool)
    rows, windows = [], []
    right, total = np.zeros(len(POLICIES)), np.zeros(len(POLICIES))
    idx = np.arange(n)
    for t in range(1, max(CHECKS)+1):
        # Fresh exact four-state answers, balanced in shuffled blocks in simulation.
        if (t-1) % 4 == 0:
            order = rng.random((4, n)).argsort(axis=0)
        answer = order[(t-1) % 4]
        noise = np.array([-.07, .04, .04, -.01])[answer] + .09*(draw()-.5)
        base = .38 + .10*skill + .12*(1-np.exp(-t/90)) + .12*(t >= onset) + noise
        willing = alive & (draw() < clip(.39 + .22*(~first) + .09*drive, .1, .87))
        willing[TILT] &= ~cross_m  # fall back to neutral after evidence of harm
        # A visible pre-treatment marker, e.g. an omitted defender in a witness tap.
        # Assumed 65% predictive ONLY in the marker world. The policy sees no effect.
        marker = draw() < .5
        linked = marker == (draw() < .65)
        # Day-one causal increment among those using the cue, on the probability scale.
        effect = {'null':0., 'small':.10*sign, 'strong':.30*sign,
                  'reverse':(.30 if t <= FLIP else -.30)*sign,
                  'stages':np.where(t<onset, -.10, np.where(t<onset+42, .30, -.14)),
                  'fade':.30*sign, 'delayed':-.045, 'harm':-.18, 'dropout':0.,
                  'marker':np.where(linked, .30, -.30)}[world]
        if world == 'dropout':
            # A difficult day lowers both latent accuracy and the likelihood of
            # returning after a cue, within the same person. There is no skill effect.
            hard = draw() < .5
            base += np.where(hard, -.15, .15)
            r1 = clip(r0 - .02 - .30*hard - .08*(~first), .08, .93)
        # 45% of timely returns on day 1, remainder day 4. Late returns on day 16.
        # Durable component fades with a 12-day half-life. In delayed, its onset
        # is after the very next probe and its half-life is 35 days.
        life = 35 if world == 'delayed' else 12
        decay4 = 2**(-3/(.45 if world == 'fade' else 5))
        b1, b4 = base + memory*2**(-1/life), base + memory*2**(-4/life)
        def score(x):
            return clip(x, .04, .96)
        u0 = r0 * (.45*score(b1) + .55*score(b4))
        used_u1 = r1 * (.45*score(b1+effect) + .55*score(b4+effect*decay4))
        delta = take_rate * (used_u1 - u0)
        # All policies share user traits and exogenous random draws within each world.
        p[LINE], p[CUE], p[COIN] = 0, 1, .5
        p[LAST] = greedy(ring.sum(axis=0))
        mean = beta[:, :, 1] / beta.sum(axis=2)
        p[[POOL, OBS, REV]] = greedy(mean[:, 1] - mean[:, 0])
        p[TILT] = .5 + .25*np.sign(recent)*((count[TILT] >= MIN_OFFERS) & (abs(recent) >= GATE))
        p[CAP] = .5 + .30 * clip(cap/1.5, -1., 1.) * (count[CAP] >= 4)
        p[MARK] = marker
        p[ORACLE] = (delta[ORACLE] > 0)
        a = willing & (draw() < p)
        used = a & (draw() < take_rate)
        # Cue makes immediate assisted answers easier even when it impairs transfer.
        revision = draw() < np.where(first, .975, .22 + .45*used)
        # Single uniform for timely return, late return or permanent departure.
        u_ret = draw()
        response = alive & (u_ret < np.where(used, r1, r0))
        keep = alive & (u_ret < 1 - np.where(used, quit1, quit0))
        gap = np.where(response, np.where(draw() < .45, 1, 4), 16)
        fade = np.where(gap == 1, 1., np.where(gap == 4, decay4, decay4**5))
        memory *= 2.**(-gap/life)
        correct = keep & (draw() < score(base + memory + used*effect*fade))
        hit = response & correct
        memory += used * (.032 if world == 'delayed' else .20 * effect * fade)
        # All gains or losses below are opportunity-level, not per observed completer.
        count += willing
        cues += a
        hits += hit
        joint += willing & hit
        answered += willing & response
        net_revision += willing*(revision.astype(float)-first)
        regret += willing*(np.maximum(0, delta) - p*delta)
        eligible_signal = willing & (abs(delta) > 1e-9)
        right_now = eligible_signal * np.where(delta>0, p, 1-p)
        informative += eligible_signal
        aligned += right_now
        tilts += willing & (p != .5)
        ever_tilt = np.maximum(ever_tilt, willing & (p != .5))
        if world == 'reverse':
            right += right_now.sum(axis=1)
            total += eligible_signal.sum(axis=1)
            if t in (FLIP, FLIP+12, FLIP+36, FLIP+60, max(CHECKS)):
                for i, name in enumerate(POLICIES):
                    windows.append(dict(end=t, policy=name, p_better=right[i]/total[i]))
                right.fill(0.)
                total.fill(0.)
        # Resolve all assigned offers by the deadline. A miss is 0 for the joint
        # endpoint, even when the participant would remain offline forever.
        for j, i in enumerate((POOL, OBS, REV)):
            use = willing[i] & response[i] if i == OBS else willing[i]
            result = revision[i] if i == REV else hit[i]
            beta[j, a[i].astype(int), result.astype(int), idx] += use
        k = willing[LAST]
        ring[last_count[k] % 4, idx[k]] = np.where(a[LAST, k] == hit[LAST, k], 1, -1)
        last_count += k
        cap = clip(cap + willing[CAP]*2*(a[CAP]-p[CAP])*(2.*hit[CAP]-1), -3, 3)
        k = willing[TILT]
        d = 2*(a[TILT]-p[TILT])*(2.*hit[TILT]-1)
        recent[k] = RHO*recent[k] + d[k]
        lplus[k] += np.log1p(BET*d[k])
        lminus[k] += np.log1p(-BET*d[k])
        cross_p |= lplus >= BOUNDARY
        cross_m |= lminus >= BOUNDARY
        alive, first = keep, correct
        if t in CHECKS:
            for i, name in enumerate(POLICIES):
                denom = count[i].sum()
                gap100 = (hits[i]-hits[LINE])*(100/t)
                rows.append(dict(world=world, visits=t, policy=name,
                    offers=count[i].mean(), p_cue=cues[i].sum()/denom,
                    survived=alive[i].mean(), joint_per_offer=joint[i].sum()/denom,
                    accuracy_if_answered=joint[i].sum()/answered[i].sum(),
                    timely_per_offer=answered[i].sum()/denom,
                    revision_gain=net_revision[i].sum()/denom,
                    hits_per_100=100*hits[i].mean()/t, gain_vs_line_100=gap100.mean(),
                    paired_se=gap100.std(ddof=1)/np.sqrt(n),
                    regret_per_100=100*regret[i].sum()/denom,
                    p_better=aligned[i].sum()/informative[i].sum() if informative[i].sum() else '',
                    p_tilt=tilts[i].sum()/denom, ever_tilt=ever_tilt[i].mean(),
                    cross_for=cross_p.mean() if i == TILT else '',
                    cross_against=cross_m.mean() if i == TILT else ''))
    return rows, windows


if __name__ == '__main__':
    ap = ArgumentParser()
    ap.add_argument('--players', type=int, default=16384)
    ap.add_argument('--seed', type=int, default=941273)
    args = ap.parse_args()
    rows, windows = [], []
    for x in WORLDS:
        print(x, flush=True)
        r, w = simulate(x, args.players, args.seed)
        rows.extend(r)
        windows.extend(w)
    write_table('stress', rows)
    write_table('switch', windows)
