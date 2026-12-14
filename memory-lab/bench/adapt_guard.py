"""Synthetic replay and a counterexample to over-interpreting a mixture bound."""
import argparse
from collections import Counter
from dataclasses import dataclass
import itertools
import json
import math
from pathlib import Path
from blend import adjusted,blend,positive
from residual_ledger import board,mock,check


@dataclass(frozen=True)
class Source:
    ref:str
    training:bool
    prefix:str
    castle:float
    played:str

    def load(self):
        b=board(self.prefix)
        p=mock(b,{"e1g1":self.castle,"d2d4":.9-self.castle})
        check(b,p)
        assert b.turn and b.fullmove_number==4 and self.played in p
        return b.fen(en_passant="legal").rsplit(" ",2)[0],positive(p)


def replay(rows,query):
    # One known player, color, turn and model version. May is the training block here.
    count={"actual":Counter(),"maia":Counter()}
    seen=set()
    ids=set()
    consumed=[]
    bits=0.
    scoring=False
    for row in rows:
        assert row.ref not in ids
        ids.add(row.ref)
        key,p=row.load()
        if row.training:
            assert not scoring
            count["actual"][row.played]+=1
            count["maia"].update(p)
        elif key not in seen:
            scoring=True
            # Forecasts depend on all eligible training records even after they are scored.
            q=positive(adjusted(p,count))
            bits+=math.log2(q[row.played]/p[row.played])
            consumed.append(row.ref)
        seen.add(key)
    key,p=query.load()
    assert key not in seen
    q=positive(adjusted(p,count))
    return consumed,bits,blend(p,q,bits)["e1g1"]


def withdrawal():
    train_a=Source("a",True,"Nf3 d5 g3 Nc6 Bg2 e5",.7,"d2d4")
    train_b=Source("b",True,"Nf3 Nf6 g3 g6 Bg2 Bg7",.2,"d2d4")
    score_a=Source("c",False,"Nf3 d5 g3 Nc6 Bg2 e5",.7,"e1g1")
    score_b=Source("d",False,"Nf3 e6 g3 d5 Bg2 c5",.55,"d2d4")
    query=Source("q",False,"Nf3 d5 g3 e6 Bg2 Nf6",.55,"d2d4")
    full=[train_a,train_b,score_a,score_b]
    before,d0,f0=replay(full,query)
    later,d1,f1=replay(full[1:],query)
    end,d2,f2=replay(full[2:],query)
    assert before==["d"] and later==end==["c","d"]
    assert d0!=d1 and abs(d2)<1e-10 and math.isclose(f2,.55)
    stats={"actual":{"d2d4":1},"maia":train_b.load()[1]}
    p=query.load()[1]
    wrong=blend(p,positive(adjusted(p,stats)),d0)["e1g1"]
    assert not math.isclose(wrong,f1)
    return {"qualifying_decisions":[len(before),len(later),len(end)],"log2_odds":[d0,d1,d2],
            "castle_probabilities":[f0,f1,f2],"stale_after_first_withdrawal":wrong}


def losses(sequence):
    # Abstract two-choice distributions. Each bit sum is the log loss from the first step.
    a={"x":.9,"y":.1}
    b={"x":.1,"y":.9}
    maia=personal=mixture=0.
    for m in sequence:
        p=blend(a,b,maia-personal)
        maia-=math.log2(a[m])
        personal-=math.log2(b[m])
        mixture-=math.log2(p[m])
        assert mixture<=min(maia,personal)+1+1e-10
        expected=min(maia,personal)+1-math.log2(1+2**(-abs(maia-personal)))
        assert math.isclose(expected,mixture,abs_tol=1e-10)
    return maia,personal,mixture


def drift():
    n=0
    for seq in itertools.product("xy",repeat=10):
        losses(seq)
        n+=1
    before=losses("y"*16)
    after=losses("y"*16+"x"*8)
    fresh=losses("x"*8)
    return {"binary_sequences":n,"full_excess_vs_best":after[2]-min(after[:2]),
            "last_eight_excess_vs_a":after[2]-before[2]-fresh[0],
            "last_eight_excess_after_reset_vs_a":fresh[2]-fresh[0]}


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,default=Path("adapt-results.json"))
    args=p.parse_args()
    s=json.dumps({"synthetic":True,"source_replay":withdrawal(),"abrupt_change":drift()},indent=2)+"\n"
    print(s)
    args.out.write_text(s)
