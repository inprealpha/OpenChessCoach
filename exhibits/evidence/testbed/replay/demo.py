# SPDX-License-Identifier: AGPL-3.0-or-later
"""Run two examples offline with only the Python standard library. No chess engine or model is loaded."""
import json
from pathlib import Path


def forecast(row, seen):
    raw = row['maia']
    assert set(raw) == set(row['legal'])
    weights = {m: p ** (5/6) * 3 ** seen.count(m) for m, p in raw.items()}
    total = sum(weights.values())
    return {m: z/total for m, z in weights.items()}


def admissible(row):
    brief = row['brief']
    wide = row['all_moves']
    return {m for m, cp in brief.items()
            if cp >= max(-75, max(brief.values()) - 35)
            and wide[m] >= max(-75, max(wide.values()) - 35)}


def run(item):
    a, q, y = item['branches']
    u, v = item['observed'], item['additional']
    assert u in a['legal'] and v in q['legal']
    p = forecast(q, [u])
    ask = max(p.values()) <= .5
    prior = forecast(y, [u])
    after = forecast(y, [u, v])
    ok = admissible(y)
    print('After', item['parent'], 'the game continued', a['reply'], a['legal'][u])
    print('Generated alternative', q['reply'], 'with learner maximum', f'{max(p.values()):.1%}')
    if ask:
        print('Ask. Suppose the learner chooses', q['legal'][v])
    else:
        print('Skip. This example uses a second recorded game with', q['legal'][v])
    print('A new opponent move is', y['reply'])
    for m in item['compare']:
        label = 'eligible for review' if m in ok else 'excluded from recommendations'
        print(f"  {y['legal'][m]:5}  {prior[m]:6.1%} to {after[m]:6.1%}     "
              f"focused check {y['focused'][m]['cp']:+d} cp     {label}")
    if ok:
        weighted = max(sorted(ok), key=after.get)
        fallback = max(sorted(ok), key=y['maia'].get)
        latest = next((action for action in [v, u] if action in ok), fallback)
        print('First screened option by forecast', y['legal'][weighted])
        print('First screened option by direct reuse', y['legal'][latest])
    else:
        print('No recommendation.')
    print()


if __name__ == '__main__':
    data = Path(__file__).resolve().parents[1] / 'evidence' / 'examples.json'
    for example in json.loads(data.read_text()):
        run(example)
