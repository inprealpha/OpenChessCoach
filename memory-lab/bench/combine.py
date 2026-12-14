"""Post hoc deployment arithmetic over disjoint opportunity-weighted groups."""
import argparse
import gzip
import json
import math
from pathlib import Path


def combine(aggregate,exact,prefix=""):
    assert aggregate["timing"]["forecast"]["stamp"]==exact["stamp"]
    groups=aggregate["forecast"]["groups"]
    root=groups[prefix+"all"]
    repeats=exact["groups"][prefix+"repeat"]
    novel=groups[prefix+"novel"]
    n=root["decisions"]
    assert repeats["decisions"]==groups[prefix+"training_repeat"]["decisions"]
    untouched=n-repeats["decisions"]-novel["decisions"]
    assert untouched>=0
    base=root["methods"]["maia"]["decision_mean"]

    def hits(group,method):
        y=group["decisions"]*group["methods"][method]["decision_mean"]["top1"]
        assert abs(y-round(y))<.001
        return round(y)

    def replace(group,method):
        scores=group["methods"]
        delta=hits(group,method)-hits(group,"maia")
        bits=group["decisions"]*(scores["maia"]["decision_mean"]["bits"]-
                                scores[method]["decision_mean"]["bits"])
        return delta,bits

    def report(parts):
        extra=sum(d for d,bits in parts)
        saved=math.fsum(bits for d,bits in parts)/n
        return {"correct":hits(root,"maia")+extra,"net_correct":extra,
                "top1":round((hits(root,"maia")+extra)/n,8),"bits_saved":round(saved,7),
                "bits_lost":round(base["bits"]-saved,7)}

    last=replace(repeats,"last")
    count=replace(repeats,"same_1")
    rows={"maia":report([]),"exact_last":report([last]),"exact_one":report([count])}
    stack=[count]
    for t in (4,8,14):
        group=groups[prefix+"novel_turn"+str(t)]
        stack.append(replace(group,"maia_oe"))
        rows["exact_one_plus_new_through_"+str(t)]=report(stack)
    new_four=groups[prefix+"novel_turn4"]
    if "recent12" in new_four["methods"]:
        rows["exact_one_plus_new_four_recent12"]=report([count,replace(new_four,"recent12")])
    return {"decisions":n,"matched_training":repeats["decisions"],"new":novel["decisions"],
            "repeated_without_training":untouched,"methods":rows}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("aggregate",type=Path)
    parser.add_argument("exact",type=Path)
    args=parser.parse_args()
    trial=json.loads(gzip.decompress(args.aggregate.read_bytes()))
    same=json.loads(args.exact.read_bytes())
    out={"weighting":"decisions","posthoc":True,"june":combine(trial,same)}
    if trial["sample"].get("sensitivity"):
        out["november"]=combine(trial,same,"late_")
    print(json.dumps(out,indent=2))
