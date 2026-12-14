# SPDX-License-Identifier: AGPL-3.0-or-later
"""One-question repertoire tests. No future answer, result or held-out reply is used to choose a question."""
from collections import Counter
import math
import json
import numpy as np
from model import board
from bank import pull
from trials import grow


def normalize(x, axis=None):
    return x/x.sum(axis=axis, keepdims=True)


def entropy(p):
    return -np.sum(p*np.log2(np.maximum(p, 1e-99)))


def convert(prefix, san):
    b = board(prefix)
    return b.parse_san(san).uci()


class Context:
    """A legal opponent reply and a conditional distribution over the learner's legal moves."""

    def __init__(self, root, r):
        self.r = r
        self.prefix = root.p+(r,)
        self.board = board(self.prefix)
        self.reply = root.b.parse_san(r).uci()
        self.prob = root.prior[self.reply]
        moves = root.db[self.prefix]
        self.uci = tuple(moves.keys())
        self.san = {self.board.san(self.board.parse_uci(m)): i for i, m in enumerate(self.uci)}
        self.index = {x: i for i, x in enumerate(self.uci)}
        self.maia = np.array(list(moves.values()))
        self.ent = entropy(self.maia)
        self.quiet = not self.board.is_check()

    def calibrated(self, temp):
        return normalize(self.maia**(1.0/temp))

    def san_index(self, m):
        if m in self.san:
            return self.san[m]
        return self.index[self.board.parse_san(m).uci()]


class Root:
    def __init__(self, p, db):
        self.p = p
        self.b = board(p)
        self.db = db
        self.prior = db[p]
        self.nodes = {}
        self.common = [self.get(self.b.san(self.b.parse_uci(m))) for m in list(self.prior)[:5]]
        # The latent default moves are defined entirely by likely opponent replies at this parent.
        d = Counter()
        for c in self.common:
            for a, prob in zip(c.uci, c.maia):
                d[a] += prob*c.prob
        self.types = tuple(m for m, v in d.most_common() if v > 1e-4)
        self.mix = normalize(np.array([d[m] for m in self.types]))
        self.id = {m: i+1 for i, m in enumerate(self.types)}

    def get(self, r):
        if r not in self.nodes:
            self.nodes[r] = Context(self, r)
        return self.nodes[r]


class PersonModel:
    """One latent ordinary move per parent or no preference. The probe is a Bayesian experiment."""

    def __init__(self, root, temp=1.0, boost=24, null=.5):
        self.root = root
        self.temp = temp
        self.boost = boost
        self.null = null
        self.start = np.append(null, (1-null)*root.mix)
        self.p = {}
        self.infos = {}

    def table(self, x):
        if x not in self.p:
            tab = x.calibrated(self.temp)[:, None]*np.ones(len(self.start))
            for act, i in x.index.items():
                j = self.root.id.get(act)
                if j is not None:
                    tab[i, j] *= self.boost
            self.p[x] = normalize(tab, axis=0)
        return self.p[x]

    def update(self, prior, x, i):
        return normalize(prior*self.table(x)[i])

    def predict(self, prior, x):
        return self.table(x) @ prior

    def information(self, prior, x, y):
        # I(answer at x ; answer at y), conditional on earlier responses.
        joint = (self.table(x)*prior) @ self.table(y).T
        independent = (joint.sum(1)[:, None]*joint.sum(0)[None, :])
        return float(np.sum(joint*np.log2(joint/independent)))

    def value(self, anchor, idx, probe, prior, target=None):
        key = (anchor, idx, probe, target)
        if key not in self.infos:
            if target is not None:
                v = self.information(prior, probe, target)
            else:
                possible = [z for z in self.root.common if z is not anchor and z is not probe]
                v = sum(z.prob*self.information(prior, probe, z) for z in possible)/sum(z.prob for z in possible)
            self.infos[key] = v
        return self.infos[key]

    def ask(self, anchor, idx, b, c):
        p = self.update(self.start, anchor, idx)
        return max((b, c), key=lambda x: (self.value(anchor, idx, x, p), x.prob, x.reply))


def lookup(trials, db, min_support=8):
    roots = Counter(t.prefix for t in trials)
    chosen = sorted([r for r, n in roots.items() if n >= min_support])
    states = {r: Root(r, db) for r in chosen}
    # Build only contexts that occur in the initial four opportunities.
    for t in trials:
        if t.prefix in states:
            root = states[t.prefix]
            for a in t.answers[:4]:
                x = root.get(a.reply)
                _ = x.san_index(a.move)
    return states


def cast(t, roots):
    root = roots[t.prefix]
    choices = [root.get(a.reply) for a in t.answers[:4]]
    moves = [x.san_index(a.move) for x, a in zip(choices, t.answers)]
    return root, choices, moves


def simple(y, ctx, idx, temp, boost):
    # A strong, small fallback: temperature-scaled Maia plus a fixed additive log-odds bonus per match.
    p = y.calibrated(temp)
    for x, i in zip(ctx, idx):
        j = y.index.get(x.uci[i])
        if j is not None:
            p[j] *= boost
    return normalize(p)


def choose(model, a, i, b, c, policy):
    if policy == 'active':
        return model.ask(a, i, b, c)
    if policy == 'common':
        return max((b, c), key=lambda z: (z.prob, z.reply))
    if policy == 'entropy':
        return max((b, c), key=lambda z: (z.ent, z.prob, z.reply))
    if policy == 'next':
        return b
    raise KeyError(policy)


def dev(t): return t.player % 5 == 0


def load(summary=False):
    trials = grow()
    db = pull('priors.jsonl')
    roots = lookup(trials, db)
    sel = [t for t in trials if t.prefix in roots]
    train = [t for t in sel if dev(t)]
    test = [t for t in sel if not dev(t)]
    if summary:
        print('sample', len(sel), 'roots', len(roots), 'distinct players', len({t.player for t in sel}))
        print('dev and evaluation', len(train), len(test), len(
            {t.player for t in train}), len({t.player for t in test}))
    return train, test, roots


def tune(trials, roots):
    records = [cast(t, roots) for t in trials]
    simple_scores = Counter()
    latent_scores = Counter()
    for temp in (.8, 1, 1.2, 1.4, 1.6):
        # Train for the passive (more common) question, never on test people.
        for boost in (1, 1.5, 2, 3, 4, 6, 9, 15, 25):
            losses = []
            for root, (a, b, c, y), (i, j, k, l) in records:
                q = choose(None, a, i, b, c, 'common')
                h = j if q is b else k
                pred = simple(y, (a, q), (i, h), temp, boost)
                losses.append(-math.log2(pred[l]))
            simple_scores[temp, boost] = float(np.mean(losses))
        for boost in (4, 12, 36, 108, 324):
            for null in (.1, .35, .65, .9):
                losses = []
                models = {}
                for root, (a, b, c, y), (i, j, k, l) in records:
                    if root not in models:
                        models[root] = PersonModel(root, temp, boost, null)
                    m = models[root]
                    q = choose(m, a, i, b, c, 'common')
                    h = j if q is b else k
                    prior = m.update(m.update(m.start, a, i), q, h)
                    losses.append(-math.log2(m.predict(prior, y)[l]))
                latent_scores[temp, boost, null] = float(np.mean(losses))
        print('temperature', temp, 'simple', simple_scores.most_common()
              [-2:], 'latent', latent_scores.most_common()[-2:], flush=True)
    bests = min(simple_scores, key=simple_scores.get)
    bestl = min(latent_scores, key=latent_scores.get)
    bestm = min((t for t, b in simple_scores if b == 1), key=lambda t: simple_scores[t, 1])
    return dict(temp=bestm, simple=bests, latent=bestl, dev_raw=simple_scores[1, 1], dev_calibrated=simple_scores[bestm, 1], dev_simple=simple_scores[bests], dev_latent=latent_scores[bestl])


if __name__ == '__main__':
    train, test, roots = load(True)
    result = tune(train, roots)
    print(result)
    with open('settings.json', 'w') as f:
        json.dump(result, f, indent=2)
