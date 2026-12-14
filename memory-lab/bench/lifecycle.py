"""Generated sequences of edits, temporary exclusions, report erasure and source withdrawal."""
import argparse
from collections import Counter
import json
from pathlib import Path
import random
import secrets
import tempfile
from vault import Denied, Conflict, Grant, Moment, Vault


def run(file):
    key = secrets.token_bytes(32)
    reader, writer = [Vault(file,"A",key) for _ in range(2)]
    rng = random.Random(149)
    state = {}
    stats = Counter()

    def grant():
        return Grant("A",reader.revision,100)

    def pending(method="cached"):
        return reader.prepare(grant(),0,"fork","rapid",60,method)

    def before(i, name):
        return f"r{i}x{name}"

    def expected():
        items = [(ref,x) for ref,x in state.items() if x["allow"]]
        items.sort(key=lambda y:-y[1]["day"])
        rows = items[:6]
        misses = [(ref,x) for ref,x in rows if x["miss"]]
        reason = None if not misses else misses[0][1]["report"]
        return [r for r,x in rows],len(misses),reason

    def test():
        a,b = (reader.deliver(pending(m),0) for m in ("indexed","cached"))
        assert a == b
        actual = ([x["ref"] for x in a["sources"]],a["misses"],a.get("player_report",{}).get("statement"))
        assert actual == expected()
        assert reader.c.execute("SELECT count(*) FROM moments").fetchone()[0] == len(state)
        assert reader.c.execute("SELECT count(*) FROM reports").fetchone()[0] == sum(
            x["report"] is not None for x in state.values())
        stats["states_checked"] += 1

    seq = 0
    for day in range(1,31):
        name = before(day,seq)
        item = Moment(name,day,result="miss" if day%3 else "clean")
        writer.ingest([item],writer.revision,trusted=True)
        state[name] = {"day":day,"allow":True,"report":None,"miss":bool(day%3)}
    test()
    for step in range(256):
        ref = rng.choice(sorted(state))
        obj = state[ref]
        action = rng.choice(("exclude","restore","report","report","clear","withdraw"))
        old = pending()
        initial = writer.revision
        if action in ("exclude","restore"):
            obj["allow"] = action == "restore"
            changed = writer.allow_coaching(ref,obj["allow"],initial,user=True)
        elif action == "report":
            obj["report"] = rng.choice(("saw_it","did_not_see","unsure"))
            changed = writer.report(ref,obj["report"],"synthetic note "+ref,initial,user=True)
        elif action == "clear":
            obj["report"] = None
            changed = writer.withdraw_report(ref,initial,user=True)
        else:
            changed = writer.withdraw(ref,initial,user=True)
            del state[ref]
            try:
                writer.ingest([Moment(ref,obj["day"])],writer.revision,trusted=True)
            except Conflict:
                stats["stale_reimports_rejected"] += 1
            else:
                raise AssertionError("withdrawn record returned")
        if action in ("clear","withdraw"):
            q = reader.c.execute("SELECT count(*) FROM terms WHERE terms MATCH ?", (ref,)).fetchone()[0]
            assert q == 0
        assert reader.revision == initial + int(changed)
        if changed:
            try:
                reader.deliver(old,0)
            except Denied:
                stats["pending_replies_revoked"] += 1
            else:
                raise AssertionError("stale reply released")
        else:
            assert reader.deliver(old,0) == reader.deliver(pending(),0)
            stats["idempotent_no_ops"] += 1
        stats[action] += 1
        test()
        if action == "withdraw":
            seq += 1
            day = obj["day"]
            name = before(day,seq)
            writer.ingest([Moment(name,day)],writer.revision,trusted=True)
            state[name] = {"day":day,"allow":True,"report":None,"miss":True}
            test()
        if step%32 == 31:
            reader.close()
            reader = Vault(file,"A",key)
            stats["reopens"] += 1
            test()
    reader.close()
    writer.close()
    return {"synthetic": True, "operations":256, "counts":stats}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,default=Path("lifecycle-results.json"))
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(dir=".") as folder:
        output = json.dumps(run(Path(folder)/"mutable.sqlite"),indent=2)+"\n"
    print(output)
    args.out.write_text(output)
