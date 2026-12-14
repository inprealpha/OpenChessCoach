# SPDX-License-Identifier: AGPL-3.0-or-later
# Adapted on 2026-12-14 for the retained 2014 aggregate results.
"""Check saved totals and arithmetic without a model, archive or network."""
from hashlib import sha256
import json
from math import isclose
from pathlib import Path

from memory_rule import PRIOR_STRENGTH

ROOT = Path(__file__).resolve().parent
FROZEN = {
    'VALIDATION-PLAN.md': '146cb031778a5233f0e1344c8dc56db7f453e39b8bfdd2fa4f32e6bd79200821',
    'validation-digests.txt': '2ed7cb02396fa2d8c66b1c13315c992106576915229fce354783db7f6e7da1de',
    'SIMPLE-CHECK.md': 'd60bebdd466384abaa73c6b54c690f3c5c8ac2ef3900f1e51f4a979dc8d1b159',
    'fresh-digests.txt': '8ee1dafcca240b84ed34bf27f3f363c0c8fd0bdc2e395432ed4c0f1e1d80d49b',
    'evidence/boards.json': 'd59212c39131c8ac55c126c158864b96b399cc48a8d374bde4d20277d960a890',
}

if not __debug__:
    raise RuntimeError('Run without Python optimization to enable all checks.')


def load(name):
    return json.loads((ROOT / 'evidence' / f'{name}.json').read_text())


def close(a, b):
    assert isclose(a, b, rel_tol=1e-9, abs_tol=1e-10), (a, b)


def compare_saved(name, candidate):
    """Require matching structure, exact counts and floating-point agreement."""
    def check(expected, actual, path):
        if isinstance(expected, dict):
            assert expected.keys() == actual.keys(), path
            for field, item in expected.items():
                check(item, actual[field], path + '.' + field)
        elif isinstance(expected, list):
            for i, (x, y) in enumerate(zip(expected, actual, strict=True)):
                check(x, y, f'{path}[{i}]')
        elif isinstance(expected, float):
            assert isclose(expected, actual, abs_tol=1e-10, rel_tol=1e-9), (path, expected, actual)
        else:
            assert expected == actual, (path, expected, actual)
    check(load(name), candidate, name)


def check_period(name, manifest, months):
    report = load(name)
    hashes = (ROOT / manifest).read_text().splitlines()
    assert [f['sha256'] for f in report['files']] == [s.split()[0] for s in hashes]
    assert [(f['year'], f['month']) for f in report['files']] == [(2014, m) for m in months]
    assert report['boards'] == len(load('boards')) == 378
    close(report['prior_strength'], PRIOR_STRENGTH)
    close(report['prior_strength'], (1 - report['weight']) / report['weight'])
    labels = ('january', 'february') if months[0] == 1 else ('march', 'april')
    for f, key in zip(report['files'], labels, strict=True):
        assert f['games'] >= f['eligible'] >= f['six'] >= f['seven'] >= report[key] > 0
    groups = report['results']
    assert groups['first']['n'] <= report[labels[1]]
    assert groups['first']['n'] == groups['first_revisits']['n'] + groups['first_none']['n']
    assert groups['first_revisits']['n'] == groups['first_one']['n'] + groups['first_several']['n']
    for group, row in groups.items():
        n = row['n']
        if name == 'validation':
            assert 0 < row['white_accounts'] <= n and 0 < row['black_accounts'] <= n
        for copy in row['copy'].values():
            expected = groups['first_revisits']['n'] if group == 'first' else n
            assert copy['n'] == (0 if group == 'first_none' else expected)
            if copy['n']:
                close(copy['hits'] / copy['n'], copy['fraction']['estimate'])
                if name == 'validation':
                    subset = groups['first_revisits'] if group == 'first' else row
                    close(subset['metrics']['table_counts']['top1'] - copy['hits'] / copy['n'],
                          copy['personal_count_minus_copy']['estimate'])
        for field, difference in row['paired']['table_counts-full_table'].items():
            close(row['metrics']['table_counts'][field] - row['metrics']['full_table'][field],
                  difference['estimate'])
            lower, upper = difference['ci95']
            close((lower + upper) / 2, difference['estimate'])
            assert lower <= upper
    baseline = groups['first_none']['metrics']
    for field in ('bits', 'brier', 'top1'):
        close(baseline['full_table'][field], baseline['table_counts'][field])
        for method in ('full_table', 'table_counts'):
            avg = sum(groups[k]['n'] * groups[k]['metrics'][method][field]
                      for k in ('first_none', 'first_one', 'first_several')) / groups['first']['n']
            close(avg, groups['first']['metrics'][method][field])


def check_nearby():
    selected = load('nearby')
    c = selected['coverage']
    assert c['visits'] == load('simple')['results']['first']['n']
    assert c['visits'] >= c['other_route'] >= c['available']
    assert c['available'] == c['usable'] + c['near_unavailable_here'] + c['exact_unavailable_there']
    assert c['usable'] == selected['all']['usable']['n']
    for family in ('all', 'changed_white', 'unchanged_white', 'same_san', 'board_newer', 'start_newer'):
        both = selected[family]['usable']
        split = selected[family]['conflicting']
        assert both['n'] - both['same_answer'] == split['n']
        assert split['board_hits'] + split['start_hits'] + split['neither'] == split['n']
        for row in (both, split):
            close((row['board_hits'] - row['start_hits']) / row['n'], row['difference']['estimate'])


def check_forks():
    results = load('forks')
    stages = ('first_visit', 'prior_history', 'repeated_fourth', 'new_reply_and_two_fifths',
              'prior_fifth_legal', 'prior_fifth_repeated')
    for field in ('accounts', 'decisions'):
        for group in ('all', '1300s'):
            values = [results[group][s][field] for s in stages]
            assert values == sorted(values, reverse=True)
        for stage in stages:
            assert results['all'][stage][field] >= results['1300s'][stage][field]
            for group in ('all', '1300s'):
                row = results[group][stage]
                assert 0 < row['accounts'] <= row['decisions']


def main():
    for name, digest in FROZEN.items():
        assert sha256((ROOT / name).read_bytes()).hexdigest() == digest, name
    assert len({row['fen'] for row in load('boards')}) == 378
    check_period('simple', 'fresh-digests.txt', (1, 2))
    check_period('validation', 'validation-digests.txt', (3, 4))
    check_nearby()
    check_forks()
    print('Verified the plans, source manifests, position list and aggregate arithmetic.')


if __name__ == '__main__':
    main()
