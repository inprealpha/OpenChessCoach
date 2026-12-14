"""Verify the reduced tables from the coaching experiments."""
import csv
from hashlib import sha256
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def records(name):
    with (ROOT / name).open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def keyword(text):
    """Python port of the reference keyword rules, checked on all 18 rows."""
    words = text.lower()
    def matches(choices):
        return bool(re.search(r"\b(" + choices + r")\b", words, re.ASCII))
    if not matches("i|me|my|mine"):
        return None
    capture = matches(r"take|takes|took|taking|grab\w*|captur\w*|back")
    if capture and matches("rook"):
        return "take"
    if not matches("king"):
        return None
    if capture and matches("only|alone|nobody|nothing|else"):
        return "other"
    if matches("forced?|must|had to|no other|one choice|only choice"):
        return "exceptKing"
    if matches("move|moving|stay|still|keep|off"):
        return "stay"
    return None


def routing():
    folder = ROOT / "personal-protocol"
    for stem in ("freeze", "responses", "baseline"):
        for line in (folder / (stem + ".sha256")).read_text().splitlines():
            digest, path = line.split()
            assert sha256((folder / path).read_bytes()).hexdigest() == digest
    keys = read("personal-protocol/grading/key.json")
    text = (folder / "blind/worksheet.md").read_text(encoding="utf-8")
    phrases = dict(re.findall(r"^\| (\d\d) \| (.*) \|$", text, re.M))
    assert len(phrases) == len(keys) == 18
    def call(route):
        line = ["Bxf7+", "Rxf7"] if route == "take" else ["Bxf7+"]
        return dict(line=line, test=route) if route else None
    for run, errors in [("response-a", []), ("response-b", []), ("lexical", ["02", "07", "10", "14"])]:
        replies = read("personal-protocol/grading/" + run + ".json")
        assert len(replies) == 18 and all(set(r) == {"id","call"} for r in replies)
        by_key = {r["id"]: r["call"] for r in replies}
        assert by_key.keys() == keys.keys()
        if run == "lexical":
            assert by_key == {k: call(keyword(s)) for k,s in phrases.items()}
        wrong = [k for k in sorted(keys) if by_key[k] != call(keys[k])]
        assert wrong == errors
        extra = sum(keys[k] is None and by_key[k] is not None for k in wrong)
        assert extra == (3 if run == "lexical" else 0)
        print(run, 18-len(wrong), "exact choices of 18,", extra, "unwanted offers")
    totals = read("personal-protocol/ordinary.json")["totals"]
    assert totals["kingOnlyButCanDecline"] + totals["kingHasToTake"] == totals["onlyKingCanTake"]
    print("Direct checks with only a king capture and an escape", totals["kingOnlyButCanDecline"],
          "of", totals["onlyKingCanTake"])


def mentor():
    data = [{k: int(v) if v else None for k,v in r.items()} for r in records("mentor/decisions.csv")]
    assert len(data) == 255
    kept = []
    for r in data:
        if r["root"] + max(r["repair"], r["ideal"]) > 135 or r["root"] - r["alternative"] > 135:
            continue
        assert r["actual"] is not None
        if r["root"] - r["actual"] <= 135:
            kept.append(r)
    assert len(kept) == 222
    assert [sum(r[k] for r in kept) for k in ("played_danger","policy_picked_safe","policy_named_reply","exact")] == [12,221,218,53]
    extra = [r for r in kept if r["other_attempt"] and
             r["other_root"] - r["other_move"] <= 135 and
             r["other_root"] + r["other_repair"] <= 135 and
             r["other_repair"] >= -180 and r["other_reply"] >= -90 and
             r["other_repair"] + r["other_reply"] >= 170]
    assert len(extra) == 19 and sum(r["immediate"] for r in extra) == 13
    print("Counterplay retained", len(kept), "of 255, with 53 exact lines and", len(extra), "alternatives")


def shortcuts():
    data = [{k:int(v) for k,v in r.items()} for r in records("transfer/decisions.csv")]
    assert len(data) == 144 and sum(r["costly_played"] for r in data) == 13
    keys = ("rules_pass", "blind_pass", "aware_pass")
    for sample, n, expected in [(1, 49, [22,29,43]),(2,95,[43,51,79])]:
        cases = [r for r in data if r["sample"] == sample]
        assert len(cases) == n and [sum(r[k] for r in cases) for k in keys] == expected
    assert sum(r["blind_pass"] > r["aware_pass"] for r in data) == 0
    assert sum(r["blind_pass"] < r["aware_pass"] for r in data) == 42
    for risk,safe,wanted in [("ignore_danger","ignore_safe",218),("play_danger","play_safe",284),
                             ("ignore_danger","ignore_danger",144),("play_danger","play_repair",285)]:
        got = sum(r[risk] + 1 - r[safe] for r in data)
        assert got == wanted
    print("Full passes from 144 exercises", *(sum(r[k] for r in data) for k in keys))


def forecasts():
    feb = read("testbed/evidence/february.json")
    means = feb["means"]
    n = feb["n"]
    assert (n, feb["asked"], feb["people"]) == (1182, 708, 606)
    assert [round(n * means[x][1]) for x in ("A","gate","AB")] == [528,562,565]
    fraction = feb["asked"]/n
    for k in range(3):
        expected = (1-fraction)*means["A"][k] + fraction*means["AB"][k]
        gain = means["gate"][k] - expected
        assert abs(gain - feb["deltas"]["gate minus random"][k][0]) < 1e-10
    print("Selective opening forecast compared with random asking", round(100*feb["deltas"]["gate minus random"][1][0], 3), "points")
    screen = read("testbed/evidence/reuse.json")
    assert screen["n"] == feb["safe_both"]["n"] == 592
    for a, b in [("gate", "reuse_gate"), ("reuse_gate", "reuse_A")]:
        change = screen[a + " minus " + b]
        assert round(screen["n"]*(screen["hit"][a] - screen["hit"][b])) == change["new_hits"] - change["old_hits"]
        assert round(screen["n"]*change["delta"][0]) == change["new_hits"] - change["old_hits"]
    for edit, flags in [("frozen", [1937,1946]),("adjusted", [1943,1927])]:
        d = read("memory/" + edit + ".json")
        turns = [d["novel_turn" + str(i)] for i in (4,8,14)]
        novel = d["novel"]
        assert sum(t["decisions"] for t in turns) == novel["decisions"]
        for row in [novel, *turns]:
            for item in (row["methods"].values() if row is novel else ()):
                bins = item["bins_n_correct_sum_confidence"]
                assert sum(k[0] for k in bins) == row["decisions"]
                assert abs(sum(k[1] for k in bins)/row["decisions"] - item["decision_mean"]["top1"]) < 1e-8
            for metric,key,sign in [("bits","bits_saved",-1), ("top1","top1_gain",1)]:
                base, own = [row["methods"][k] for k in ("maia", "maia_oe")]
                diff = sign * (own["account_mean"][metric] - base["account_mean"][metric])
                assert abs(diff - own["vs_maia"][key]["mean"]) < 2e-8
        june = d["combined"]["june"]
        assert june["decisions"] == june["new"] + june["matched_training"] + june["repeated_without_training"]
        assert june["new"] == novel["decisions"] and june["matched_training"] == d["repeat"]["decisions"]
        def hit(row, method):
            return round(row["methods"][method]["decision_mean"]["top1"] * row["decisions"])
        repeated = hit(d["repeat"],"same_1") - hit(d["repeat"],"maia")
        new = hit(novel,"maia_oe") - hit(novel,"maia")
        assert june["methods"]["exact_one"]["net_correct"] == repeated
        assert june["methods"]["exact_one_plus_new_through_14"]["net_correct"] == repeated + new
        ex = d["exercises"]
        slots = ex["with_three_games"] * 3
        assert slots == 3600
        assert [round(slots * ex["methods"][k]["account_mean"]["error_05"]) for k in ("maia","maia_oe")] == flags
        paired = ex["methods"]["maia_oe"]["vs_maia"]["error_05_gain"]
        assert round(slots * paired["mean"]) == flags[1]-flags[0]
        print(edit, "additional correct moves on repeats and new boards", repeated, new,
              "flags across 3,600 slots", *flags)


if __name__ == "__main__":
    routing()
    mentor()
    shortcuts()
    forecasts()
