"""Read the standard CC0 Lichess Jan 2013 stream, keeping no usernames, IDs, moves after turn 7, results or grade data."""
import os,re,json,io,gzip,zstandard,collections,time,sys,hashlib
CACHE=os.getenv("CACHE","rows.gz")
class Source:
    def __init__(self,f): self.f=f; self.sha=hashlib.sha256()
    def read(self,n=-1):
        b=self.f.read(n); self.sha.update(b); return b
from collections import Counter
END=14
def extract():
    aliases = {}
    t=time.perf_counter()
    rows=[]
    skipped=Counter()
    with open(os.environ['ARCHIVE'],'rb') as f:
        source=Source(f)
        with io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(source,closefd=False),encoding='utf-8') as stream:
            fields={}
            for line in stream:
                if line.startswith('['):
                    k, v = line[1:-1].split(' "',1)
                    fields[k] = v.split('"')[0]
                elif line.startswith('1.'):
                    try:
                        d = fields['UTCDate']+'T'+fields['UTCTime']
                        players=[aliases.setdefault(fields[k].casefold(), len(aliases)) for k in ('White','Black')]
                        elo=[int(fields[k+'Elo']) for k in ('White','Black')]
                        base,inc=map(int,fields['TimeControl'].split('+'))
                        typ=fields['Event'].split()[1]
                    except Exception:
                        skipped['header']+=1; fields={}; continue
                    if 'FEN' in fields or 'Variant' in fields or fields['Result'] not in ('0-1','1-0','1/2-1/2') or players[0]==players[1]:
                        skipped['odd']+=1;fields={};continue
                    cleaned=re.sub(r'\{[^}]*\}|\d+\.(?:\.\.)?|[!?]',' ',line).split()
                    if cleaned[-1] in ('0-1','1-0','1/2-1/2','*'): cleaned.pop()
                    if len(cleaned)<2:
                        skipped['short']+=1;fields={}; continue
                    if any(x[0] not in 'abcdefghNBRQKO' for x in cleaned[:END]):
                        skipped['moves']+=1;fields={};continue
                    rows.append((d,players,elo,base+40*inc,typ,cleaned[:END]))
                    fields={}
    rows.sort(key=lambda row:row[0])
    print('sha256',source.sha.hexdigest())
    print('games',len(rows),'players',len(aliases),'excluded',dict(skipped),'speed',Counter(row[4] for row in rows),'in_s',time.perf_counter()-t)
    with gzip.open(CACHE,'wt',compresslevel=1) as f:
        for i,r in enumerate(rows):
            print(json.dumps(r,separators=(',',':')),file=f)
    return rows
def load():
    with gzip.open(CACHE,'rt') as f:
        return [json.loads(line) for line in f]
def cohorts(rows,train=15,test=10,anchor='2013.01.16',speed=0):
    cut=anchor[:-2]+'%02d'%(int(anchor[-2:])-1)
    train_ids=collections.defaultdict(list)
    test_ids=collections.defaultdict(list)
    for i,(date,players,elo,tc,typ,san) in enumerate(rows):
        if tc<speed: continue
        if date<cut: side=train_ids
        elif date>=anchor: side=test_ids
        else: continue
        for c,pid in enumerate(players):
            side[pid,c].append(i)
    return {(player,c):(ids[-train:],test_ids[player,c][:test]) for (player,c),ids in train_ids.items() if len(ids)>=train and len(test_ids[player,c])>=test}
if __name__=='__main__':
    rows=extract() if '--extract' in sys.argv else load()
    for speed in (0,180):
        for games in (10,15,25):
            co=cohorts(rows,train=games,speed=speed,anchor=os.getenv('ANCHOR','2013.01.16'))
            print(speed,games,'histories',len(co),'players',len(set(p for p,c in co)),'games',len(set(i for hist,fut in co.values() for i in hist+fut)))
