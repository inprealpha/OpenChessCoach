"""Offline consistency checks. Python standard library only. Does not re-run model or engine."""
import gzip
import hashlib
import json
from pathlib import Path
import re
import check_trial
import combine
import lesson_trial
import shortlist


ROOT=Path(__file__).resolve().parent.parent
RESULTS=ROOT/"results"


def read(path):
    raw=path.read_bytes()
    if path.suffix==".gz":
        raw=gzip.decompress(raw)
    return json.loads(raw)


def check():
    assert __debug__, "Run without Python optimization to enable assertions"
    for line in (ROOT/"SHA256SUMS").read_text().splitlines():
        digest,name=line.split()
        assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest()==digest,name
    for folder in ("frozen","sensitivity"):
        directory=ROOT/folder
        for line in (directory/"SHA256SUMS").read_text().splitlines():
            digest,name=line.split()
            assert hashlib.sha256((directory/name).read_bytes()).hexdigest()==digest,name
    for path in ROOT.rglob("*.py"):
        compile(path.read_bytes(),str(path),"exec")
    for path in ROOT.rglob("*.md"):
        for target in re.findall(r"\]\(([^)]+)\)",path.read_text()):
            if not target.startswith(("http","#")):
                assert (path.parent/target.split("#")[0]).exists(),(path,target)
    for path in RESULTS.glob("*.json"):
        read(path)
    assert lesson_trial.run()==read(RESULTS/"lesson-results.json")
    anonymous=gzip.decompress((ROOT/"bench"/"cases.json.gz").read_bytes())
    assert len(json.loads(anonymous))==5000
    digest=hashlib.sha256(anonymous).hexdigest()
    assert digest==read(RESULTS/"cases-results.json")["input_sha256"]
    assert digest==read(RESULTS/"portable-results.json")["digest"]
    print("Verified protocol files, local links, lesson arithmetic and puzzle input hashes")
    original=None
    for label in ("frozen","adjusted"):
        source=RESULTS/("maia-"+label+".json.gz")
        blend=RESULTS/("blend-"+label+".json")
        exact=RESULTS/("exact-"+label+".json")
        check_trial.verify(source,False,blend,exact)
        trial=read(source)
        ranking=trial["exercises"]
        summaries=read(RESULTS/"shortlist-results.json")[label]
        for name,values in summaries.items():
            for key,calculation in values.items():
                comparison=ranking["methods"][name]["vs_maia"][key+"_gain"]
                assert shortlist.histogram(comparison,ranking["with_three_games"])==calculation["counts_by_net_change_minus3_to_plus3"]
        manifest=trial["sample"]["frames"]
        if original is None:
            original=manifest
        else:
            assert manifest[:len(original)]==original
        results=read(RESULTS/("combined-"+label+".json"))
        assert combine.combine(trial,read(exact))==results["june"]
        if label=="adjusted":
            assert combine.combine(trial,read(exact),"late_")==results["november"]
    print("Verified shared archive windows and disjoint-group totals")


if __name__=="__main__":
    check()
