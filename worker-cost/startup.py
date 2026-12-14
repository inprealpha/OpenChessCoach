"""Verify the ten single-move browser startup observations."""
from pathlib import Path
from collections import Counter
import json,re
base=Path(__file__).resolve().parent
rows={}
for f in sorted(base.glob('*.json')):
 raw=f.read_text()
 assert not re.search(r'(?i)https?://|pairUrl|#pair=|Bearer[ ]|[?&]token=',raw)
 d=json.loads(raw)
 b,s,x,c,t=[d[k] for k in ['appName','phase','browserName','config','tap']]
 assert f.name=='.'.join([b,s,x,c,t,'json'])
 assert all(d['verifyHealth'][k] for k in ['healthy','pidMatches','verify'])
 assert all(v for _,v in d['verifyHealth']['checks'])
 assert d['isolation']['isolated'] and d['isolation']['opener']=='same-origin' and d['isolation']['embedder']=='require-corp'
 assert d['engine']=={'depth':14 if c=='production' else 10,'multiPv':5,'singleThread':c!='production'}
 assert d['boardMove']['e4'] and d['afterMove']['connection']
 expected=s=='after' or c=='verify'
 assert expected==d['afterMove']['gradeVisible'],f
 if expected:
  assert 'ungraded' not in d['afterMove']['labels'] and d['lines']['depth']==[d['engine']['depth']]
  if s=='after':assert d['lines']['expanded']==5
 else:
  assert d['afterMove']['ms']>=25000 and d['lines']['count']==0
  assert d['workers']==['stockfish-18-lite.js']
 if t=='observe':
  workers=d['workerEvents']
  first=workers[0]
  if c=='production':
   assert first['build']=='threaded' and first['ready']>=1
   if s=='before':assert first['bestmove']==0 and 'WASM out of bounds' in first['errors']
   else:
    assert first['commands'][1]=='go depth 4'
    if x=='webkit':
     assert first['terminated'] and first['errors'] and workers[1]['build']=='single'
     assert workers[1]['bestmove']==2 and not workers[1]['errors']
    elif x=='chromium':
     assert len(workers)==1 and first['ready']==2 and first['bestmove']==3 and not first['errors']
  else:
   assert len(workers)==1 and first['build']=='single' and first['ready']==1 and first['bestmove']==2
   assert first['commands'].count('go depth 10')==2 and 'go depth 4' not in first['commands']
 rows[f.stem]=d
 print(f.stem, d['afterMove']['labels'],d['afterMove']['ms'], d['lines'])
assert len(rows)==10
print('Verified',len(rows),'browser startup records.')
