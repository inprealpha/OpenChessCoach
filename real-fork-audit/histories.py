"""Load CC0 Lichess samples locally. All player and game identifiers remain in RAM."""
from collections import Counter, defaultdict
import csv, re, io, hashlib, sys, datetime, os
from pathlib import Path
from typing import NamedTuple
CSV = Path(os.environ['OCC_GAME_CSV'])
NOISE = re.compile(r"\{[^}]*\}|\d+\.+|\$\d+")
FILTER = re.compile(r"^[a-hKQRBNO]")
class Game(NamedTuple):
    date: str
    id: int
    side: int  # 0 white, 1 black
    rating: int
    moves: tuple

def checked(path, sha):
    raw = path.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == sha, 'CC0 source changed'
    return raw

def rows(name):
    if name == 'mirror':
        raw = checked(CSV, 'e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129')
        for r in csv.DictReader(io.StringIO(raw.decode('utf8'))):
            day = datetime.datetime.fromtimestamp(int(float(r['created_at']))/1000,datetime.timezone.utc)
            if r['winner'] in ('white','black','draw'):
                yield r['id'], day.isoformat(), (r['white_id'],r['black_id']), (r['white_rating'],r['black_rating']), r['moves']
        return
    raise ValueError("Only the public CSV is used here")

def dataset(name):
    history = defaultdict(list)
    seen=set()
    stats=Counter()
    for uid,(gid,stamp,pair,ratings,moves) in enumerate(rows(name)):
        stats['eligible_rows'] += 1
        names=tuple(u.strip().casefold() for u in pair)
        if set(names) & {'','anonymous','?','computer'} or names[0]==names[1]: continue
        if gid in seen: continue
        seen.add(gid)
        tokens=tuple(x.rstrip('!?') for x in NOISE.sub(' ',moves).split() if FILTER.match(x))[:10]
        if len(tokens)<3: continue
        for idx in (0,1):
            if len(tokens)>=3+idx:
                rating=ratings[idx]
                history[names[idx]].append(Game(stamp,uid,idx,int(rating) if rating.isnumeric() else 0,tokens))
        stats['unique_games']+=1
    values = [sorted(v, reverse=True) for v in history.values()]
    stats['accounts']=len(values)
    stats['sides']=sum(len(h) for h in values)
    stats.update({f'at_least_{n}':sum(len(h)>=n for h in values) for n in (2,3,5,10,15,20,30,50,100,150,151)})
    return values,dict(stats)

if __name__=='__main__':
    for name in sys.argv[1:] or ('mirror',):
        h,stats=dataset(name)
        print(name,stats,flush=True)
