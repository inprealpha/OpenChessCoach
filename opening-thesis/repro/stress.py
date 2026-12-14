"""Longer independent searches on the published deck. These do not choose the deck."""
from engine import Engine,after
from audit import describe
import chess,json,sys
from pathlib import Path
N=2000000
def run(include_sound,reciprocal_only=False):
    cards=json.load(open('release/deck.json'))['cards']
    cases=json.load(open('release/proofs.json'))['cases']
    result={};probes={}
    with Engine() as sf:
        def test(b):
            pos=b.fen()
            if pos not in probes:
                cp,pv,dep=sf.analyse(b,N)
                probes[pos]=dict(cp=cp,pv=pv,san=describe(b,pv),depth=dep)
            return probes[pos]
        def grade(b,m,force=False):
            root=test(b)
            best=root['pv'][0]==m
            branch=after(b,m)
            child=test(branch) if force or not best else None
            raw=root['cp']+child['cp'] if child else None
            return dict(source=b.fen(),move=m,top=best,child=branch.fen() if child else None,rawGap=raw,gap=0 if best else raw)
        for c in cards:
            name=c['key'];result[name]=[]
            for d,z in zip(c['directions'],cases[name],strict=True):
                base=chess.Board(z['depthSearch']['changed']['fen'])
                h=after(base,d['habit'])
                verdict=dict(habit=grade(base,d['habit'],True),counter=grade(h,d['counter']))
                if include_sound or (reciprocal_only and len(c['directions'])==2):
                    g=chess.Board(z['depthSearch']['usual']['fen'])
                    verdict['usual']=grade(g,d['habit'],True)
                    verdict['adjustment']=grade(base,d['adjustment'],True)
                result[name].append(verdict)
                print(name,*[a['gap'] for a in verdict.values()],flush=True)
    out=dict(engine='Stockfish 17.1',nodes=N,hashMB=8,threads=1,
             convention='Scores refer to the side to move in each FEN. Gaps use zero for the top choice. Raw gap sums both scores, including an independently checked top choice.',
             tests=result,positions=probes)
    Path('stress.json').write_text(json.dumps(out,separators=(',',':'),allow_nan=False)+'\n')
if __name__=='__main__':run('--sound' in sys.argv,'--reciprocal' in sys.argv)
