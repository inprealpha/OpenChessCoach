# SPDX-License-Identifier: AGPL-3.0-or-later
"""Secondary robustness test against an oracle that has both actual ratings on the test board."""
import json
import time
import numpy as np
from collections import defaultdict
from policy import cast, choose, load, simple
from evaluate import Cluster, score
from model import Model
from prospective import options


def rated(test, roots, settings):
    model = Model()
    tic = time.time()
    out = defaultdict(list)
    spent = []
    supported = []
    players = []
    for n, t in enumerate(test):
        root, (a, b, c, y), (i, j, k, l) = cast(t, roots)
        q = choose(None, a, i, b, c, 'common')
        h = j if q is b else k
        t0 = time.process_time()
        probs = model(y.board, t.answers[3].elo, t.answers[3].rival)
        spent.append(time.process_time()-t0)
        match = y.maia
        y.maia = np.array([probs[m] for m in y.uci])
        out['rated'].append(score(y.maia, l))
        out['anchor'].append(score(simple(y, [a], [i], *settings['simple']), l))
        out['additional'].append(score(simple(y, [a, q], [i, h], *settings['simple']), l))
        opts = options(root, a)
        covered = bool(opts and opts[0] in (b, c))
        if covered and opts[0] is not q:
            correct = opts[0]
            h2 = j if correct is b else k
            separate = score(simple(y, [a, correct], [i, h2], *settings['simple']), l)
        else:
            separate = out['additional'][-1]
        out['generated_answer'].append(separate)
        supported.append(covered)
        players.append(t.player)
        y.maia = match
        if n % 500 == 499:
            print(n+1, round(time.time()-tic, 2), flush=True)
    result = {}
    for name, mask in [('all', np.ones(len(test), bool)), ('generated', np.array(supported))]:
        values = {k: np.array(v)[mask] for k, v in out.items() if k != 'generated_answer'}
        if name == 'generated':
            values['additional'] = np.asarray(out['generated_answer'])[mask]
        c = Cluster(np.array(players)[mask])
        result[name] = dict(n=int(mask.sum()), means={k: v.mean(axis=0).tolist() for k, v in values.items()}, contrasts={
                            base: [c.estimate(values['additional'][:, i]-values[base][:, i]) for i in range(3)] for base in ('rated', 'anchor')})
    return result, 1000*np.percentile(spent, [50, 90, 95, 99])


if __name__ == '__main__':
    train, test, roots = load(True)
    with open('settings.json') as f:
        settings = json.load(f)
    result, latency = rated(test, roots, settings)
    print('model CPU milliseconds, p50 p90 p95 p99', np.round(latency, 3))
    print(result)
    with open('rating.json', 'w') as f:
        json.dump(result, f, indent=2)
