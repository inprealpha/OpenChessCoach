"""Check aggregate arithmetic, paired counts, cohort nesting and source hashes."""
from hashlib import sha256
import json
from pathlib import Path
import sys

here = Path(__file__).parent
def digest(path):
    return sha256((here/path).read_bytes()).hexdigest()

def verify(path):
    data = json.loads(Path(path).read_text())
    inputs, a, all_, low = (data[k] for k in ('inputs','audit','all','under1500'))
    assert inputs['script'] == digest('test.mjs') and inputs['protocol'] == digest('PROTOCOL.md')
    assert sum(a['lengths']) == a['sampled'] == 4096
    assert a['archiveRows'] >= a['keptGames'] >= a['windowGames']
    assert a['windowGames'] + a['sharedGames'] == all_['complete'] * 6
    assert a['anchorsConfirmed'] == all_['anchors']
    assert a['decodedGames'] == all_['complete'] + 5 * all_['anchors']
    assert a['explicitChoicesChecked'] == all_['candidates']
    d = data['drawAudit']
    assert d['decodedAccountGames'] + a['invalidGames'] == a['decodedGames']
    assert d['windowsWithLaterCheck'] <= d['affectedWindows'] <= d['continued']
    assert d['windowsWithLaterCheck'] <= d['laterOwnLiveCheck']
    assert d['noEarlierOwnCheck'] <= d['laterOwnLiveCheck'] <= d['continued']
    assert max(d['threefold'], d['halfmove100']) <= d['continued'] <= d['threefold'] + d['halfmove100']
    for key in all_:
        if key != 'policies':
            assert low[key] <= all_[key]
    for group in [all_,low]:
        assert group['complete'] >= group['anchors'] == group['neverReturned'] + group['returning']
        assert group['returning'] <= group['matchedGames'] <= group['returning'] * 5
        assert group['matchedGames'] <= group['candidates']
        base,king,two = [group['policies'][i] for i in ('earliest','king','twoWithKing')]
        for t in [base,king,two]:
            assert t['allWork'] + t['mixed'] == t['yes']
            assert t['allOrForced'] == t['allWork'] + t['forced'] - t['allAndForced']
            assert t['allAndForced'] <= min(t['allWork'],t['forced'])
            assert t['allOrForced'] + t['mixed'] <= group['returning']
            assert t['firstContrast'] == t['yesToNo'] + t['noToYes']
            assert t['anyContrast'] <= t['firstContrast'] + t['mixedLater']
            assert max(t['mixedLater'], t['firstContrast']) <= t['anyContrast'] <= group['returning']
            assert t['allWork'] <= t['uniformExpected'] <= t['yes']
            assert t['allWork'] <= t['firstLegal'] <= t['yes']
            assert t['firstChanged'] <= t['changed'] <= t['inspectedMoreThanOne']
            assert t['changed'] + t['exhausted'] <= group['matchedGames']
            assert t['inspectedMoreThanOne'] + group['matchedGames'] <= t['inspected']
            assert t['inspected'] <= min(group['candidates'], t['maxInspected'] * group['matchedGames'])
            for k, pair in t.get('vsEarliest',{}).items():
                assert t[k] - base[k] == pair['added'] - pair['removed']
                assert pair['added'] <= group['returning'] - base[k] and pair['removed'] <= base[k]
                if k not in ('mixedLater','anyContrast'):
                    assert pair['added'] + pair['removed'] <= t['firstChanged']
        assert base['inspected'] == group['matchedGames'] <= king['inspected'] <= two['inspected']
        assert king['firstChanged'] == base['allWork'] - king['allWork']
        assert two['firstChanged'] == base['allOrForced'] - two['allOrForced']
        assert base['allWork'] >= two['allWork'] >= king['allWork']
        assert base['forced'] >= two['forced'] and king['forced'] >= two['forced']
        assert base['mixed'] <= king['mixed'] <= two['mixed']
        assert king['firstChanged'] == king['mixed'] - base['mixed'] + base['yes'] - king['yes']
        assert king['vsEarliest']['yes']['added'] == 0
        assert king['vsEarliest']['firstLegal']['added'] == 0
        assert king['uniformExpected'] <= base['uniformExpected']
        assert king['vsEarliest']['firstContrast']['added'] == king['vsEarliest']['yesToNo']['added']
        assert king['vsEarliest']['firstContrast']['removed'] == king['vsEarliest']['noToYes']['removed']
        assert two['vsEarliest']['forced']['added'] == 0
        for t in (king,two):
            assert t['vsEarliest']['allWork']['added'] == 0
            assert t['vsEarliest']['allOrForced']['added'] == 0
            assert t['vsEarliest']['mixed']['removed'] == 0
            assert sum(t['vsEarliest']['yes'].values()) == sum(t['vsEarliest']['firstContrast'].values())
    print(inputs['month'], 'verified')
for filename in sys.argv[1:]:
    verify(filename)
