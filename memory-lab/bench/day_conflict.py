"""Changing a source reference must not decide a lesson."""
import argparse
from itertools import product
import json
from pathlib import Path
import secrets
from vault import Vault,Moment,Grant,Denied,classify_first


def run():
    originals=set()
    comparisons=repairs=0
    for swap,reverse,drop in product((False,True),repeat=3):
        v=Vault(":memory:","A",secrets.token_bytes(32))
        first,second=("d","c") if swap else ("c","d")
        group=[Moment("a",1),Moment("b",2),Moment(first,3),Moment(second,3,result="clean")]
        v.ingest(group[::-1] if reverse else group,v.revision,trusted=True)
        def read(method="indexed"):
            return v.prepare(Grant("A",v.revision,100),0,"fork","rapid",9,method)
        old=classify_first(v.scan("fork","rapid",9,"indexed"),"fork","rapid")
        originals.add(old["action"])
        with v.c:
            v.c.execute("INSERT INTO brief VALUES(?,?,?,?,?)",("fork","rapid",9,v.revision,json.dumps(old)))
        current=read("cached")
        report=v.deliver(current,0)
        assert report==v.deliver(read(),0)
        assert report["action"]=="compare" and report["days"]==report["misses"]==2
        assert [r["ref"] for r in report["mixed_dates"][0]]==[first,second]
        comparisons+=1
        v.withdraw(first if drop else second,v.revision,user=True)
        try:
            v.deliver(current,0)
        except Denied:
            pass
        else:
            raise AssertionError("Cached comparison survived a source withdrawal")
        action=v.deliver(read("cached"),0)["action"]
        assert action==("check_transfer" if drop else "practice")
        repairs+=1
        v.close()
    assert originals=={"practice","check_transfer"}
    return {"synthetic":True,"original_rule_actions":sorted(originals),
            "mixed_rule_action":"compare","mixed_comparisons":comparisons,
            "withdrawal_recomputations":repairs}


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,default=Path("day-results.json"))
    args=p.parse_args()
    text=json.dumps(run(),indent=2)+"\n"
    print(text)
    args.out.write_text(text)
