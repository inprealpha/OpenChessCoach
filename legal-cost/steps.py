"""Post hoc display audit. Check the starting diagram after asking or answering none.
Include actual replies only when they are themselves non-king answers to check.
"""
from collections import Counter
from pathlib import Path
from independent import evaluate, order
import json

def compare(month, depth):
    rows = json.loads(Path(month+'.json').read_text())['rows']
    cache = json.loads(Path(month+'-'+str(depth)+'.json').read_text())
    counts = Counter()
    for i, rank, move in cache['output']:
        row = rows[i]
        actual, j = row[2], max(0, move)
        g, _, _ = evaluate(row, 8)
        low, _, _ = evaluate(row, 7)
        if j:
            before, after = order(row[8][0]), order(row[8][j])
            counts['higher' if after > before else 'same' if after == before else 'lower'] += 1
        if g[0]['bad'] and not g[j]['bad']:
            counts['rescued_to_sound'] += g[j]['sound']
            counts['rescued_both'] += low[0]['bad'] and not low[j]['bad']
        if g[j]['bad'] and not g[0]['bad']:
            counts['introduced_both'] += low[j]['bad'] and not low[0]['bad']
        for name, answers in [('first',[0,1]), ('both',[j,int(j==0)]), ('one',[j])]:
            # The two previous policies replay alternatives, then the game.
            steps = [m for m in answers if m != actual]
            if actual >= 0:
                steps.append(actual)
            assert len(set(steps)) == len(steps)
            if name == 'one':
                assert steps[0] == j
            counts[name+'_boards'] += 1
            counts[name+'_named'] += g[answers[0]]['bad']
            counts[name+'_first'] += g[steps[0]]['bad']
            counts[name+'_mismatch'] += steps[0] != answers[0]
            counts[name+'_any_costly'] += any(g[m]['bad'] for m in steps)
            sound = sum(g[m]['sound'] for m in steps)
            counts[name+'_any_sound'] += sound >= 1
            counts[name+'_two_sound'] += sound >= 2
    return counts

if __name__ == '__main__':
    for d in (10, 14):
        sums = Counter()
        for file in ['scores','december']:
            sums.update(compare(file,d))
        print(d, dict(sums))
        assert sums['first_boards'] == sums['both_boards'] == sums['one_boards'] == 1101
        assert sums['first_first']==553
        assert sums['one_mismatch']==0
        assert sums['one_first']==sums['one_named']==(79 if d==10 else 77)
        if d == 14:
            assert [sums[k] for k in ('higher','same','lower','rescued_to_sound','rescued_both','introduced_both')]==[652,7,36,330,323,1]
            for name,line in [('first',[427,553,274,690,941,341]),
                             ('both',[77,437,613,639,988,362]),
                             ('one',[77,77,0,138,984,144])]:
                assert [sums[name+'_'+k] for k in ('named','first','mismatch','any_costly','any_sound','two_sound')]==line
    print('Display checks passed.')
