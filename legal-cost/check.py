"""Replay scores with the standard library. Optionally compare with the app grader."""
from collections import Counter
from pathlib import Path
import json
import subprocess
import sys

from independent import evaluate, policies, summarize
from panel import report

if not __debug__:
    raise SystemExit('Enable Python assertions.')
if len(sys.argv) > 2:
    raise SystemExit('Usage: python3 -B check.py [OpenChessCoach checkout]')
project = Path(sys.argv[1]).resolve() if len(sys.argv) == 2 else None
files = ['scores', 'december']
methods = ['first', 'actual', 'cheap', 'maia', 'shallow', 'top10', 'list10', 'top14', 'list14']
totals = Counter()
parts = []
for name in files:
    filename = name+'.json'
    data = json.loads(Path(filename).read_text())
    assert data['chess'] == '1.11.2'
    assert data['stockfish'] == '38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6'
    assert data['budgets'] == [2048, 16384, 65536]
    rows = data['rows']
    assert len(rows) == sum(b['positive'] for b in data['blocks'])
    choices = {i for i, r in enumerate(rows) if len(r[1]) > 1}
    ranks, app = {}, {}
    for d in ('10', '14'):
        path = name+'-'+d+'.json'
        cached = json.loads(Path(path).read_text())
        entries = cached['output']
        assert cached['depth'] == int(d) and len(choices) == len(entries)
        ranks[d] = {i: (rank, j) for i, rank, j in entries}
        assert set(ranks[d]) == choices
        assert all((rank, j) == (-1, -1) or
                   (0 <= rank < 5 and 0 <= j < len(rows[i][1]) and rows[i][2] != -2)
                   for i, (rank, j) in ranks[d].items())
        if project:
            app[d] = json.loads(subprocess.check_output(
                ['node', 'score.mjs', str(project), filename, path]))
    # Report cases where the recorded reply is a king move separately from missing replies.
    for i in sorted(choices):
        r = rows[i]
        grp = 'king' if r[2] == -1 else 'absent' if r[2] == -2 else 'answered'
        grades, high, hold = evaluate(r, 8)
        pick = policies(i, r, ranks)
        totals[grp] += 1
        totals['bad_'+grp] += int(grades[pick['list14']]['bad'])
        totals['fallback_'+grp] += int(ranks['14'][i][0] == -1)
        j = pick["list14"]
        duo = [j, int(j == 0)]
        before, after = any(x['bad'] for x in grades[:2]), any(grades[k]['bad'] for k in duo)
        totals['old_pair'] += before
        totals['new_pair'] += after
        totals['missing_avoidable'] += grades[j]['avoidable'] and r[2] == -2
        totals['game_comes_last'] += r[2] == j and not grades[j]['bad'] and grades[duo[1]]['bad']
        totals['behind_first'] += ranks['14'][i][0] > 0
        totals['nonking_moves'] += len(r[1])
        for k in ('first', 'list14'):
            kind = 'capture' if r[1][pick[k]] else 'block'
            totals[k+'_'+kind] += 1
            totals[k+'_bad_'+kind] += int(grades[pick[k]]['bad'])
    for b, block in enumerate(data['blocks']):
        assert block['drawn'] >= block['complete'] >= block['anchors'] >= block['returns'] >= block['positive'] >= block['choice']
        assert block['maiaCalls'] == block['choice']
        totals.update({k:v for k,v in block.items() if isinstance(v,int)})
        totals['selectorNodes'] += block['nodes']['selector'][0]
        subset = [(i, r) for i, r in enumerate(rows) if r[0] == b]
        for k, n in [(7, 16384), (8, 65536)]:
            result = summarize(block, subset, ranks, k)
            parts.append((n, result))
            for method in methods:
                x = result[method]
                a, z = x['bad_prevented_new']
                assert x['bad'] == result['first']['bad'] - a + z
                assert x['bad'] == result['unavoidable'] + x['avoidable']
                if method in ('list14','list10'):
                    assert 3*x['bad'] <= 2*result['first']['bad'] and a >= 3*z
                    assert x['fall'] <= result['first']['fall']
            for d, js in app.items():
                group = js['groups'][b]
                comparable = group['choice'][str(n)]
                assert comparable['boards'] == result['choice']
                assert comparable['onlyKingHolds'] == result['king_only_hold']
                for a, z in zip(['first','game','cheap','maia','search','top','listed'],
                                methods[:5]+['top'+d,'list'+d]):
                    x, y = comparable[a], result[z]
                    assert all(x[m] == y[m] for m in ['changed','sound','bad'])
                    assert x['loss'] == y['fall'] and x['preventable'] == y['avoidable']
                    assert x['soundInstead'] == y['sound_alternative']
                    assert [x['stoppedBad'],x['addedBad']] == y['bad_prevented_new']
                    assert [x['savedHold'],x['lostHold']] == y['fall_prevented_new']
                    assert group['all'][str(n)][a]['bad'] == y['all_bad']
                    if n == 65536:
                        assert x['stableBad'] == y['bad_both']
            print(name, b+1, n, 'costly by method', *(result[m]['bad'] for m in methods))
assert [totals[k] for k in ['drawn','complete','anchors','returns','positive','choice','legalOnPositive']] == [6144,3608,2427,2409,1737,1101,7353]
assert [totals[k] for k in ['old_pair','new_pair','missing_avoidable','game_comes_last','behind_first']] == [682,630,5,360,210]
print('Samples', dict(totals))
primary = [r for n,r in parts if n==65536]
assert sum(r['single_bad'] for r in primary)==149
assert sum(r['unavoidable'] for r in primary)==70
assert [sum(r[m]['bad'] for r in primary) for m in methods]==[427,193,297,109,75,128,79,127,77]
assert [sum(r['list14']['bad_prevented_new'][i] for r in primary) for i in [0,1]]==[351,1]
print('Expected uniform', sum(r['expected_uniform_bad'] for r in primary))
for m in methods:
    values = {k:sum(r[m][k] for r in primary) for k in primary[0][m] if isinstance(primary[0][m][k],int)}
    deltas = {k:[sum(r[m][k][i] for r in primary) for i in [0,1]] for k in primary[0][m] if isinstance(primary[0][m][k],list)}
    print(m,values,deltas)
votes=report()
assert votes['ease']['items']==dict(first=3,cheap=17,tie=4)
assert votes['show']['items']==dict(first=3,cheap=19,tie=2)
panel = json.loads(Path('panel.json').read_text())
for k, answers in votes.items():
    pairs=Counter()
    for (index, _, r), answer in zip(panel, answers['choices']):
        labels, _, _=evaluate(r,8)
        pairs[(answer, int(labels[0]['bad']), int(labels[r[3]]['bad']))]+=1
    print('Voted',k,dict(pairs))
print('All comparisons passed.' if project else 'Standard-library replay passed.')
