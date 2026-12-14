# SPDX-License-Identifier: AGPL-3.0-or-later
"""After an opponent's natural inaccuracy, how often was the next move effective?"""
from collections import Counter, defaultdict
import json
import time
import numpy as np
from bank import board, pull, save
from model import engine, analyze
from outcomes import collect, Exposure, match, summary
from evaluate import Cluster


def screen(rows, replies):
    records = defaultdict(Counter)
    for x in rows:
        if x.event in replies:
            records[x.position + (x.move,)][replies[x.event]] += 1
    path = 'responses-bank.jsonl'
    prior = pull(path)
    print('Distinct positions and answers', len(records), sum(len(x) for x in records.values()), flush=True)
    t0 = time.time()
    with engine() as sf, open(path, 'a') as f:
        for i, p in enumerate(sorted(records, key=lambda p: (-sum(records[p].values()), p))):
            if p in prior:
                continue
            b = board(p)
            primary = analyze(sf, b, nodes=90000, k=4)
            first = max(primary, key=primary.get)
            record = {'best': b.san(b.parse_uci(first)), 'cp': primary[first], 'observed': {}}
            for san in sorted(records[p]):
                m = b.parse_san(san).uci()
                if m == first:
                    record['observed'][san] = [0, 0]
                else:
                    pair = analyze(sf, b, nodes=50000, k=2, moves=[first, m])
                    a = primary[first] - primary[m] if m in primary else None
                    record['observed'][san] = [a, max(pair.values())-pair[m]]
            prior[p] = record
            save(f, p, record)
            if i % 10 == 9:
                print('Review', i+1, round(time.time()-t0, 1), flush=True)
    return prior


def classify(gaps):
    primary, focused = gaps
    if focused >= 75 and (primary is None or primary >= 75):
        return 'miss'
    if focused <= 35 and primary is not None and primary <= 35:
        return 'close'
    return 'other'


def run():
    all_rows, replies = collect(with_reply=True)
    rows = [x for x in all_rows if x.high]
    memory = screen(rows, replies)
    eligible = []
    for x in rows:
        if x.event not in replies:
            continue
        after = x.position + (x.move,)
        status = memory[after]
        reply = replies[x.event]
        tag = classify(status['observed'][reply])
        # Reverse the perspective so that outcomes belong to the responding side.
        y = Exposure(x.opponent, x.player, x.rival, x.elo, -x.outcome,
                     x.speed, after, reply, tag == 'miss', x.event)
        eligible.append((y, tag, status['cp']))
    result = {'prior_inaccuracies': len(rows), 'answered': len(eligible)}
    for key, group in [('all', eligible), ('edge_75', [x for x in eligible if x[2] >= 75])]:
        c = Cluster([x.player for x, tag, cp in group])
        missed = np.array([tag == 'miss' for x, tag, cp in group], float)
        summary_data = {'n': len(group), 'accounts': c.names,
                        'counts': dict(Counter(tag for x, tag, cp in group)),
                        'miss_fraction': c.estimate(missed)}
        classified = [x for x, tag, cp in group if tag != 'other']
        summary_data['matched'] = summary(match(classified))
        result[key] = summary_data
        print(key, summary_data, flush=True)
    # Describe common boards only. Do not output full games, ratings or account-level data.
    common = Counter(x.position for x, _, _ in eligible)
    result['examples'] = []
    for p, n in common.most_common():
        if n < 20:
            continue
        cases = [(x, tag) for x, tag, cp in eligible if x.position == p]
        result['examples'].append({'opening': ' '.join(p), 'opportunities': n,
                                   'best': memory[p]['best'], 'cp': memory[p]['cp'],
                                   'played_best': sum(x.move == memory[p]['best'] for x, _ in cases),
                                   'counts': dict(Counter(tag for x, tag in cases))})
    return result


if __name__ == '__main__':
    with open('response.json', 'w') as f:
        json.dump(run(), f, indent=2)
