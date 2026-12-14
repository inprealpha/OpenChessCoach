"""Post hoc parser diagnosis only. No analysis of move quality or model scores."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent / "frozen"))
from sample import ARCHIVES, frames, records
from collections import Counter
from itertools import islice
import json, pathlib, chess

def check(san):
    b=chess.Board()
    for token in san.split():
        try:b.push_san(token)
        except ValueError:return token
    return None

out={}
for month in ARCHIVES:
    manifest=[]
    block=next(frames(month,manifest))
    stats=Counter()
    for *_, san in islice(records(month,[block],Counter()),2000):
        stats["eligible"]+=1
        fail=check(san)
        if fail is None: continue
        stats["rejected"]+=1
        if fail.endswith(('!','?')):stats["annotation_suffix"]+=1
        if check(' '.join(s.rstrip('?!') for s in san.split())) is None:
            stats["restored_by_suffix_strip"]+=1
    out[month]={"frame_sha256":manifest[0]['sha256'],"counts":stats}
    print(month,out[month])
import argparse
parser = argparse.ArgumentParser()
parser.add_argument("--out", type=Path, default=Path("annotation-results.json"))
parser.parse_args().out.write_text(json.dumps(out,indent=2)+"\n")
