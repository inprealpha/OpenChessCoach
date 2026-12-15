"""Check the aggregates against the original study and the constraints of each rule."""
from hashlib import sha256
import json
from pathlib import Path
import sys

if not __debug__:
    raise SystemExit('Run with Python assertions enabled')
here = Path(__file__).resolve().parent
prior = Path(sys.argv[1]) if len(sys.argv) > 1 else here.parent / 'king-return'
cells = ('nonKing','kingYes','kingNo','missingYes','missingNo')
def read(path):
    return json.loads(path.read_text())

def nested(lo, hi):
    if isinstance(lo, dict):
        assert lo.keys() == hi.keys()
        for key in lo:
            nested(lo[key], hi[key])
    else:
        assert type(lo) is int and type(hi) is int and 0 <= lo <= hi

def boards(t, n):
    assert n == t['n'] == sum(t[k] for k in cells)
    for k in cells:
        assert t['white'][k] + t['black'][k] == t[k]
    assert t['echoCorrect'] == t['nonKing'] + t['kingNo']
    assert t['yes'] == t['nonKing'] + t['kingYes'] + t['missingYes']
    assert t['yes'] == t['mixed'] + t['allWork']
    assert t['allWork'] <= t['firstLegal'] <= t['yes']
    assert t['oneAlternative'] <= t['kingYes'] <= t['mixed'] <= n - t['forced']
    assert t['legal'] >= 2*n - t['forced']
    assert t['legal'] >= t['answers'] + n - t['allWork']
    assert t['answers'] >= t['yes'] + t['kingYes'] - t['oneAlternative']

def paired(t, changes, baseline, n):
    assert sum(changes['yes'].values()) == sum(changes['firstContrast'].values())
    for k, v in changes.items():
        assert t[k] - baseline[k] == v['added'] - v['removed']
        assert v['added'] <= n - baseline[k] and v['removed'] <= baseline[k]
        if k not in ('anyContrast','bothLater','anyError') and changes is t.get('vsEarliest'):
            assert v['added'] + v['removed'] <= t['firstChanged']

def group(g, old):
    assert g['complete'] == old['complete']
    for k, v in g['beforeCutoff'].items():
        if isinstance(v, dict):
            for metric, count in v.items():
                assert count == old['policies'][k][metric], (k, metric)
        else:
            assert v == old[k], k
    n, games = g['returning'], g['matchedGames']
    assert g['complete'] >= g['anchors']['n'] >= n >= old['returning']
    assert n <= games <= min(5*n, g['candidates'])
    assert g['anchors']['n'] == old['anchors'] + g['afterClaim']['anchors']
    assert old['matchedGames'] + g['afterClaim']['laterGamesWithNoEarlierCheck'] <= games
    assert old['candidates'] + g['afterClaim']['laterCandidates'] <= g['candidates']
    boards(g['anchors'],g['anchors']['n'])
    boards(g['returningAnchors'], n)
    nested(g['returningAnchors'], g['anchors'])
    base, legal, played = (g[k] for k in ('earliest','legal','played'))
    assert base['inspected'] == games <= legal['inspected'] <= played['inspected'] <= g['candidates']
    assert base['changed'] == base['reverted'] == 0
    assert legal['reverted'] <= played['reverted']
    for t in (base,legal,played):
        f = t['first']
        boards(f,n)
        boards(t['later'],games)
        nested(f,t['later'])
        assert t['yes'] == f['yes'] and t['error'] == f['kingYes']
        assert t['forced'] == f['forced'] and t['mixed'] == f['mixed']
        assert t['firstContrast'] == t['yesToNo'] + t['noToYes']
        assert g['returningAnchors']['yes'] - f['yes'] == t['yesToNo'] - t['noToYes']
        assert max(t['firstContrast'], t['bothLater']) <= t['anyContrast'] <= n
        assert t['anyContrast'] <= t['firstContrast'] + t['bothLater']
        assert t['error'] <= t['anyError'] <= min(n, t['later']['kingYes'])
        assert sum(t['switched'].values()) == t['firstChanged'] <= t['changed']
        assert sum(t['fallback'].values()) == t['firstFallback'] <= t['reverted']
        assert all(t['switched'][k] + t['fallback'][k] <= f[k] for k in cells)
        assert t['changed'] + t['reverted'] <= games
        assert t['changed'] + games <= t['inspected']
        if t is not base:
            paired(t,t['vsEarliest'],base,n)
            assert t['vsEarliest']['error']['removed'] == t['vsEarliest']['anyError']['removed'] == 0
            assert t['vsEarliest']['yes']['added'] == 0
            assert t['vsEarliest']['error']['added'] == t['switched']['kingYes']
            assert t['vsEarliest']['yes']['removed'] == t['switched']['kingNo'] + t['switched']['missingNo']
    paired(played,played['vsLegal'],legal,n)
    assert played['vsLegal']['error']['removed'] == played['vsLegal']['anyError']['removed'] == 0
    assert legal['vsEarliest']['mixed']['removed'] == 0
    assert legal['fallback']['nonKing'] + legal['fallback']['missingYes'] == legal['firstFallback']
    assert not (played['fallback']['kingYes'] or played['fallback']['kingNo'])
    assert sum(played['switched'][k] for k in ('kingYes','kingNo')) == played['firstChanged']
    for key, count, changed, reverted in [('first',n,'firstChanged','firstFallback'),
                                           ('later',games,'changed','reverted')]:
        b, l, p = (t[key] for t in (base,legal,played))
        assert legal[reverted] == l['allWork'] == b['allWork'] - legal[changed]
        assert played[reverted] == count - p['kingYes'] - p['kingNo']
        assert played[reverted] + played[changed] == count - b['kingYes'] - b['kingNo']
        # Missing means the check ended the scoresheet. Played has no later check to choose.
        assert all(p[k] == b[k] for k in ('missingYes','missingNo'))
        assert p['nonKing'] + played[changed] == b['nonKing']

def verify(month):
    d, prev = read(here / (month+'.json')), read(prior / (month+'.json'))
    i, a, g = d['inputs'], d['audit'], d['all']
    original = (prior/'test.mjs').read_bytes()
    assert sha256(original).hexdigest() == prev['inputs']['script']
    assert sha256((prior/'PROTOCOL.md').read_bytes()).hexdigest() == prev['inputs']['protocol']
    sampling = original[original.index(b'// Read twice'):original.index(b'// Supplement requested')]
    assert sampling.rstrip() in (here/'cohort.mjs').read_bytes()
    assert i['month'] == prev['inputs']['month'] == month
    assert i['archive'] == prev['inputs']['archive']
    assert i['project'] == 'c492a86edfe775454a7909daddbdea615b5893d3'
    assert i['pythonChess'] == '1.11.2'
    assert set(i['hashes']) == {'PROTOCOL.md','cohort.mjs','test.mjs','replay.py'}
    for f, digest in i['hashes'].items():
        assert digest == sha256((here/f).read_bytes()).hexdigest()
    for k in ('archiveRows','duplicateSites','keptGames','tiedStarts','accounts','partition',
              'sampled','lengths','windowGames','sharedGames','missingRatings'):
        assert a[k] == prev['audit'][k], k
    assert a['sampled'] == sum(a['lengths']) == 4096 and a['lengths'][6] == g['complete']
    assert a['invalidGames'] == a['missingRatings'] == 0
    assert a['anchorsConfirmed'] == g['anchors']['n']
    assert a['explicitChoicesChecked'] == g['candidates']
    assert a['decodedGames'] == a['independentGames'] == g['complete'] + 5*g['anchors']['n']
    assert a['independentOffers'] == g['anchors']['n'] + g['candidates']
    assert a['legalMovesAssessed'] >= a['independentOffers'] >= a['echoesAssessed']
    nested(d['under1500'],g)
    for key in ('all','under1500'):
        group(d[key],prev[key])
    print(month,'verified')

for month in (sys.argv[2:] or ['2014-09','2015-09']):
    verify(month)
