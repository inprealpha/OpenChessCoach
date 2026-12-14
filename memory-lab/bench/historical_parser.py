"""Check how stripping terminal ! and ? annotations affects the old January study."""
import argparse
import json
from pathlib import Path
import re
from forecast import evaluate_moves,evaluate_castling
import source


def run():
    initial=source.NOISE
    try:
        source.NOISE=re.compile(initial.pattern+r"|[!?]+(?=\s|$)")
        h,p,s=source.parse()
    finally:
        source.NOISE=initial
    moves=evaluate_moves(h,p)
    castling=evaluate_castling(h,p)
    report={"posthoc":True,"source":s,
            "moves":{group:moves[group] for group in
                     ("turn1/repeat","turn4/repeat","turn4/new_with_history")},
            "castling":castling["groups"]["new_with_history"]}
    print(s,flush=True)
    for group,d in [*report["moves"].items(),("castling",report["castling"])]:
        print(group,d["opportunities"],{k:m["top1"] for k,m in d["models"].items()},flush=True)
    return report


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,default=Path("historical-parser.json"))
    args=parser.parse_args()
    args.out.write_text(json.dumps(run(),indent=2)+"\n")
