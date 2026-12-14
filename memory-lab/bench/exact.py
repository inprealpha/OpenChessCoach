"""Post hoc repeat test. Use with blend.py and python-chess. Output aggregates only."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
import statistics
import chess
from blend import adjusted,load,normalize,paired


def key(b):
    return b.fen(en_passant="legal").rsplit(" ",2)[0]


def history(profile):
    h = defaultdict(list)
    for g,(_r,_o,_s,line) in enumerate(profile["train"]):
        b = chess.Board()
        for ply,san in enumerate(line.split()):
            move = b.parse_san(san)
            if ply % 2 == profile["side"]:
                h[key(b)].append((g,move.uci()))
            b.push(move)
    return h


def query(case):
    b=chess.Board()
    for uci in case["prefix"]:
        b.push_uci(uci)
    return key(b)


def forecast(case, observation, count):
    p = case["maia"]
    assert observation[-1][1] == case["previous"]
    latest = {g:m for g,m in observation}
    n = Counter(latest.values())
    assert set(n) <= set(p)
    last = {m:.35*v+.65*(m==case["previous"]) for m,v in p.items()}
    result = {"maia":p, "maia_oe":adjusted(p,count), "last":last}
    for k in (1,4):
        smooth=normalize({m:k*v+n[m] for m,v in p.items()})
        result["same_"+str(k)]=smooth
        if k==4:
            result["last_or_four"]=last if len(latest)==1 else smooth
    return result,len(latest)


def evaluate(case, choices, groups, scores, gaps):
    actual=case["actual"]
    for name,p in choices.items():
        top=max(sorted(p),key=p.get)
        hit=int(top==actual)
        for group in groups:
            stats=scores[group][name]
            stats["n"]+=1
            stats["top1"]+=hit
            stats["bits"]-=math.log2(max(1e-15,p[actual]))
            stats["brier"]+=1-2*p[actual]+math.fsum(v*v for v in p.values())
            gaps[group][name][min(9,int(10*p[top]))]+=p[top]-hit


def summarize(records,gaps):
    out={}
    for label,accounts in sorted(records.items()):
        total=sum(row["maia"]["n"] for row in accounts.values())
        methods={}
        for name in next(iter(accounts.values())):
            x = {"ece10":sum(abs(v) for v in gaps[label][name].values())/total,
                 "account_mean":{}, "decision_mean":{}}
            for metric in ("top1","bits","brier"):
                x["account_mean"][metric]=statistics.mean(s[name][metric]/s[name]["n"]
                                                         for s in accounts.values())
                x["decision_mean"][metric]=sum(s[name][metric] for s in accounts.values())/total
            for ref in ("maia","last"):
                if name==ref:
                    continue
                diffs={}
                for metric,sign in (("top1",1),("bits",-1),("brier",-1)):
                    d = {i:sign*(s[name][metric]-s[ref][metric])/s[name]["n"] for i,s in accounts.items()}
                    diffs[metric]=paired(d,None)
                x["gain_vs_"+ref]=diffs
            methods[name]=x
        out[label]={"accounts":len(accounts),"decisions":total,"methods":methods}
    return out


def run(directory):
    sample=json.loads((directory/"sample.json").read_bytes())
    stamp=json.loads((directory/"timing.json").read_bytes())["forecast"]["stamp"]
    src=directory/"private"/"inputs.json.gz"
    assert hashlib.sha256(src.read_bytes()).hexdigest()==sample["input_sha256"]
    people=load(src)["profiles"]
    assert len(people)==sample["accounts"]
    gaps=defaultdict(lambda:defaultdict(Counter))
    records=defaultdict(dict)
    for i,profile in enumerate(people):
        own=load(directory/"private"/"features"/(str(i)+".json.gz"))
        assert own["stamp"]==stamp
        tests=[c for c in own["tests"] if c["previous"] is not None and len(c["maia"])>=2]
        if not tests:
            continue
        h=history(profile)
        scores=defaultdict(lambda:defaultdict(Counter))
        for case in tests:
            assert not case["new"]
            turn=str(case["turn"])
            choices,n=forecast(case,h[query(case)],own["count"][turn])
            base="late_repeat" if case.get("late") else "repeat"
            bucket="_one" if n==1 else ("_two_to_four" if n<5 else "_five_plus")
            evaluate(case,choices,(base,base+bucket,base+"_turn"+turn),scores,gaps)
        for label,s in scores.items():
            records[label][i]=s
    return release({"study":"posthoc-exact-replay-1","synthetic":sample["synthetic"],
                    "stamp":stamp,"sensitivity":sample.get("sensitivity"),"groups":summarize(records,gaps)})


def release(result):
    # Some per-turn cells have a single account. Publish counts alone for that partition.
    partition = {}
    for label in list(result["groups"]):
        if "_turn" in label:
            partition[label] = result["groups"].pop(label)["decisions"]
    result["turn_decisions"] = partition
    return result


def check():
    line="e4 e5 Nf3 Nc6 Bc4 Bc5 "
    profile={"train":[(1500,1500,0,line+m) for m in ("O-O","O-O","d3")],"side":0}
    b=chess.Board()
    for san in line.split():
        b.push_san(san)
    case={"prefix":[m.uci() for m in b.move_stack],"previous":"d2d3","actual":"e1g1",
          "maia":normalize({m.uci():1 for m in b.legal_moves})}
    h=history(profile)
    p,n=forecast(case,h[query(case)],{"actual":{},"maia":{}})
    assert n==3 and p["last_or_four"]==p["same_4"]
    scores=defaultdict(lambda:defaultdict(Counter))
    gaps=defaultdict(lambda:defaultdict(Counter))
    evaluate(case,p,["repeat"],scores,gaps)
    q=summarize({"repeat":{0:scores["repeat"]}},gaps)["repeat"]["methods"]
    assert q["last"]["account_mean"]["top1"]==0
    assert q["same_4"]["gain_vs_last"]["top1"]["mean"]==1


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    args=parser.parse_args()
    check()
    print(json.dumps(run(args.directory),sort_keys=True,separators=(",",":"),allow_nan=False))
