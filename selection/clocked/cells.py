"""Emit 64 aggregate cell totals from a complete run validated by the frozen reader."""
import argparse
import csv
import runpy
import sys
from collections import defaultdict
from pathlib import Path


def export(kit, packets):
    reader = runpy.run_path(str(kit / "report.py"))["read_packets"]
    rows, payload, _, _ = reader(packets, False)
    groups = defaultdict(list)
    for row in rows:
        groups[row["cell"]].append(row)
    assert len(groups) == 64
    writer = None
    for (month, speed, band), sample in sorted(groups.items()):
        assert len(sample) == 20
        both = [r for r in sample if r["clock"] == "bothAbove30"]
        totals = dict(month=month, speed=speed, band=band, n=len(sample),
                      eligibleSides=payload["siteCounts"][month][speed][band],
                      covered=sum(r["n"]>0 for r in sample),
                      same=sum(r["half"]["ply"]==r["listed"]["ply"] and r["n"]>0 for r in sample),
                      forecasts=sum(r["calls"] for r in sample),
                      roots=sum(r["roots"] for r in sample),
                      judgments=sum(r["judgments"] for r in sample),
                      ample=len(both))
        for prefix, key, group in [("error","error",sample), ("severe","severe",sample),
                                   ("ample","error",both)]:
            a = [r["half"][key] for r in group]
            b = [r["listed"][key] for r in group]
            totals[prefix+"Half"] = sum(a)
            totals[prefix+"Listed"] = sum(b)
            totals[prefix+"HalfOnly"] = sum(x > y for x, y in zip(a,b))
            totals[prefix+"ListedOnly"] = sum(x < y for x, y in zip(a,b))
        if writer is None:
            writer = csv.DictWriter(sys.stdout, fieldnames=list(totals), lineterminator="\n")
            writer.writeheader()
        writer.writerow(totals)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable Python assertions.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kit", type=Path)
    parser.add_argument("packet", nargs="+", type=Path)
    args = parser.parse_args()
    export(args.kit, args.packet)
