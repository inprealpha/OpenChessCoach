# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check the archived aggregate arithmetic and illustration inputs, offline, without dependencies."""
from pathlib import Path
import json
import math
import re
import sys
from demo import forecast, admissible

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(sys.argv[1]) if len(sys.argv) == 2 else ROOT / 'evidence'


def read(name):
    return json.loads((DATA / f'{name}.json').read_text())


def finite(obj):
    if isinstance(obj, dict):
        return all(finite(v) for v in obj.values())
    if isinstance(obj, list):
        return all(finite(v) for v in obj)
    return not isinstance(obj, float) or math.isfinite(obj)


def primary():
    jan = read('primary')
    assert (jan['N'], jan['players']) == (3377, 969)
    assert read('settings')['simple'] == [1.2, 3]
    gen = read('generation')
    assert gen['generation']['common']['n'] == 2080
    assert gen['swap'][2]['npairs'] == 136
    assert read('guard')['ordinary']['decision']['n'] == 1870
    feb = read('replication')
    assert feb['new']['n'] == 778 and feb['all']['n'] == 2867
    for row in feb.values():
        n = row['n']
        z = row['means']
        assert 0 <= row['asked'] <= n <= row['total']
        for score in z.values():
            assert abs(n * score[1] - round(n * score[1])) < 1e-6
        for j in range(3):
            delta = z['AB'][j] - z['A'][j]
            assert abs(delta - row['deltas']['AB minus A'][j][0]) < 1e-9
            uniform = z['A'][j] + row['asked'] / n * delta
            assert abs(z['gate'][j] - uniform - row['deltas']['gate minus random'][j][0]) < 1e-9
    independent = feb['independent']
    assert (independent['total'], independent['n'], independent['people'], independent['asked']) == (3080, 1182, 606, 708)
    assert [round(independent['means'][k][1] * 1182) for k in ('A', 'AB', 'gate')] == [528, 565, 562]
    assert independent['deltas']['gate minus random'][0][2] < 0
    assert independent['safe_both']['n'] == 592
    reach = read('reach')['repeated']
    assert reach['n'] == 1054
    assert round(reach['n'] * reach['means']['n_direct']) == 910
    assert round(reach['n'] * reach['means']['n_transfer']) == 823
    assert reach['counts']['direct_first'] + reach['counts']['transfer_before_direct'] == reach['counts']['any_new']


def boards():
    data = read('examples')
    for i, item in enumerate(data):
        game, q, future = item['branches']
        for row in (game, q, future):
            assert set(row['all_moves']) == set(row['legal']) == set(row['maia'])
            assert abs(sum(row['maia'].values()) - 1) < 1e-8
        x, y = item['observed'], item['additional']
        assert x in game['legal'] and y in q['legal']
        ask = max(forecast(q, [x]).values()) <= .5
        assert ask == (i == 0)
        after = forecast(future, [x, y])
        assert max(after, key=after.get) == item['compare'][1]
        ok = admissible(future)
        assert item['compare'][0] in ok
        assert (item['compare'][1] in ok) == (i == 0)


def extensions():
    same = read('sameboard')['independent']['any_repeat']
    assert same['n'] == 433 and same['people'] == 293
    assert read('january_rule')['n'] == 1202
    result = read('outcomes')
    assert result['risk'] == 701 and result['classified'] == 3686
    for key in ('different_people', 'same_person'):
        pairs = result[key]
        n = pairs['n']
        a = pairs['safer']['wdl']
        b = pairs['risky']['wdl']
        assert sum(a) == sum(b) == n
        assert abs((a[0] - b[0])/n - pairs['wins_safer_minus_risky'][0]) < 1e-9
    response = read('response')
    assert response['prior_inaccuracies'] == result['risk']
    for level in ('all', 'edge_75'):
        row = response[level]
        assert sum(row['counts'].values()) == row['n']
        assert abs(row['counts']['miss']/row['n'] - row['miss_fraction'][0]) < 1e-9
    routes = read('history')
    engine = read('history_model')
    assert routes['fen'] == engine['fen']
    assert routes['candidate'] == engine['move'] == 'f3e5'
    assert sum(row['all_games']['n'] for row in routes['routes']) == 101
    assert sum(row['first_by_white']['n'] for row in routes['routes']) == 70
    assert sum(row['all_games']['played'] for row in routes['routes']) == 40
    assert [round(x*100, 2) for x in engine['maia_by_route']] == [14.15, 41.45, 20.43, 32.61]
    timing = read('timing')
    assert timing['warm_query_wall']['n'] == 139
    assert timing['engine_combined']['n'] == 48
    if (DATA / 'secondary.json').is_file():
        secondary = read('secondary')
        replication = read('replication')
        for key in ('independent', 'all'):
            match = secondary[key]['agreement']
            ref = replication[key]['safe_both']
            assert match['n'] == ref['n']
            reuse = match['reuse_gate minus reuse_A']
            assert abs(reuse['delta'][0] - (reuse['new_hits'] - reuse['old_hits']) / match['n']) < 1e-9
            for label, mean in ref['means'].items():
                assert abs(match['hit'][label] - mean) < 1e-9


def integrity():
    for path in DATA.glob('*.json'):
        assert finite(json.loads(path.read_text())), path.name
    for path in ROOT.glob('*.md'):
        for target in re.findall(r'\]\(([^)]+)\)', path.read_text()):
            if '://' not in target:
                assert (path.parent / target).is_file(), target
    for path in (ROOT / 'replay').glob('*.py'):
        compile(path.read_text(), path.name, 'exec')


if __name__ == '__main__':
    integrity()
    primary()
    boards()
    extensions()
    print('Aggregate arithmetic, illustrative positions and local links passed.')
