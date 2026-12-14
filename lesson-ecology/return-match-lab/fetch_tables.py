"""Optional. Fetch 20 public Syzygy WDL files into ./tables and verify each checksum."""
import pathlib,hashlib,urllib.request
base='https://tablebase.lichess.ovh/tables/standard/3-4-5-wdl/'
pathlib.Path('tables').mkdir(exist_ok=True)
for row in open('wdl-sha256.txt'):
 sha,name=row.split()
 assert name.endswith('.rtbw') and name.split('.')[0].isalnum()
 dest=pathlib.Path("tables")/name
 if dest.is_file() and hashlib.sha256(dest.read_bytes()).hexdigest()==sha: continue
 print(name,flush=True)
 data=urllib.request.urlopen(base+name,timeout=90).read()
 assert hashlib.sha256(data).hexdigest()==sha,name
 dest.write_bytes(data)
