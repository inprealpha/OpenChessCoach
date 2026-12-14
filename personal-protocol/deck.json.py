from pathlib import Path
import json
pool={r['id']:r for r in map(json.loads,open('roots.ndjson'))}
pairs={
 'other': ('5632f01c88721ed5','df6d09934997b2c8'),
 'exceptKing': ('066d98771f8e7caf','ccb5a7d925313855'),
 'stay': ('25ad64b6cfe97ad5','f74b3d4b0a330fda'),
 'afterRook': ('f62adeaddd31e006','92853f2656551dcc'),
}
def view(i,kind):
 row=pool[i]
 assert row['publicAllowed']
 path=row['prefix'].split()
 actual=row['next'].split()
 offset=1 if kind=='afterRook' else 0
 return {'moves':path+actual[:offset],'horizon':actual[offset:offset+2]}
out={kind:[view(i,kind) for i in ids]for kind,ids in pairs.items()}
Path('examples.json').write_text(json.dumps(out,indent=2)+'\n')
delay={
 'other': ('173a0d05a828d818','b0cbd68b15273760'),
 'exceptKing': ('00d0e2a0280415d2','cc16306d38f74364'),
 'stay': ('31920456a9aeda1f','2fa534fd899f6c10'),
 'afterRook': ('3b8e26448ac5d712','2ef2b8179ddaa528'),
}
Path('later.json').write_text(json.dumps({kind:[view(i,kind) for i in ids]for kind,ids in delay.items()},indent=2)+'\n')
