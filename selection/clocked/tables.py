"""Write public descriptive tables from the aggregate files. No individual data needed."""
import csv
import json
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

HERE = Path(__file__).resolve().parent
report = json.loads((HERE/"evidence.json").read_text())
with (HERE/"cells.csv").open(newline="") as f:
    cells = list(csv.DictReader(f))
out = []


def number(x, signed=False):
    plus = "+" if signed and x>0 else ""
    return plus+str(Decimal(str(x)).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)).replace("-","−")


def delta(x):
    return number(x, True)


def section(text):
    if out and out[-1]:
        out.append("")
    out.append(text.strip())


section("""
# Recorded errors found in 1,280 games

One assigned player per game, with 640 games of each speed and 320 games in each pregame rating band. Each of the 64 combinations of month, speed and band contributes 20 games. Every assignment yielded a turn. All differences below are in **percentage points** unless expressed as counts. Positive values favor the first rule named.

## Paired outcomes

“Half only” counts games in which only half credit found the indicated outcome. “Listed only” reverses that comparison. The interval is the exact empirical percentile interval for a bootstrap of paired games within each of the 64 cells.

| Outcome | Half only | Listed only | Net | Gain | Paired 95% interval |
|---|---:|---:|---:|---:|---:|""")
for key,label in [("primary","Inaccuracy or worse"),("severe","Mistake or worse"),
                  ("ampleClockContribution","Both turns above 30 seconds¹")]:
    r = report[key]
    lo,hi = r["intervalPp"]
    out.append(f'| {label} | {r["newOnly"]} | {r["oldOnly"]} | {r["net"]:+} | {delta(r["differencePp"])} | {delta(lo)} to {delta(hi)} |')
section("""
¹ Counts the error difference only when the player had over 30 seconds on both selected turns. Every other assignment contributes zero to this row. The denominator remains 1,280.

## Selection rules

An error means Inaccuracy or worse. Severe means Mistake or worse. Unlisted counts how often the recorded move fell outside the candidate list at the chosen turn. Mean loss is the average decline in engine winning chance for that move, in chance points.

| Selector | Errors | Error rate | Severe | Severe rate | Unlisted | Mean loss |
|---|---:|---:|---:|---:|---:|---:|""")
labels = {"listed":"Listed errors", "half":"Half credit", "matched":"484/889 credit",
          "flatListed":"Listed at 1500", "flatHalf":"Half at 1500", "share":"First shortlisted turn", "uniform":"Uniform eligible turn"}
for key,label in labels.items():
    r = report["methods"][key]
    out.append(f'| {label} | {r["errors"]} | {number(r["errorPct"])}% | {r["severe"]} | {number(r["severePct"])}% | {r["unlisted"]} | {number(100*r["meanLossIfSelected"])} |')
section("""
The first shortlisted turn minimizes the number of listed sound choices divided by the number of legal moves. The uniform control uses a deterministic draw across all eligible turns. The 484/889 control uses the same listed-error requirement as half credit. At 1500, both player and opponent inputs are fixed. If a profile supplies another known rating the app may use that instead.

## Descriptive comparisons

The first and second counts are games where the first or second selector alone found an error. Same turn counts identical selections.

| First selector | Second selector | First only | Second only | Same turn | Gain |
|---|---|---:|---:|---:|---:|""")
for pair in ("half-share","half-uniform","matched-listed","half-matched","flatHalf-flatListed","half-flatHalf","listed-flatListed"):
    a,b = pair.split("-")
    r = report["controls"][pair]
    out.append(f'| {labels[a]} | {labels[b]} | {r["newOnly"]} | {r["oldOnly"]} | {r["sameSelectedTurn"]:,} | {delta(r["differencePp"])} |')
section("""
## Speed, rating and collection windows

Each row compares half credit with listed errors at the recorded pregame ratings. Half and Listed are the numbers of games in which each rule found an error. Each grouping partitions the same 1,280 games. Within-group estimates are descriptive and do not establish a difference between groups.
""")
for category,title,names in [("speed","Speed",{"blitz":"Blitz","rapid":"Rapid"}),
                             ("band","Rating",{"0":"Below 1200","1":"1200–1499","2":"1500–1799","3":"1800+"}),
                             ("month","Archive window",{})]:
    section(f"""
| {title} | Games | Half | Listed | Half only | Listed only | Net | Gain |
|---|---:|---:|---:|---:|---:|---:|---:|""")
    for key,r in report[category].items():
        rows = [c for c in cells if c[category]==key]
        a = sum(int(c["errorHalf"]) for c in rows)
        b = sum(int(c["errorListed"]) for c in rows)
        assert a-b==r["net"]
        out.append(f'| {names.get(key,key)} | {r["n"]} | {a} | {b} | {r["newOnly"]} | {r["oldOnly"]} | {a-b:+} | {delta(r["differencePp"])} |')
    out.append("")
section(f"""
Weighting each cell’s difference by the number of eligible game sides in the sampled windows after historical exclusions gives **{delta(report["observedMixPp"])} points**. This changes the speed, rating and window mix. It cannot establish how app users are distributed.

## Clock decomposition

Low means 30 seconds or less on the player’s clock before the turn. Contribution divides the net gain in each group by the full sample. The groups with a low clock are too small for a reliable estimate of the effect under time pressure.

| Which chosen turns were low | Games | Half only | Listed only | Net | Contribution |
|---|---:|---:|---:|---:|---:|""")
for key, label in [("bothAbove30","Neither"), ("bothLow","Both"),("halfOnlyLow","Half credit only"),
                   ("listedOnlyLow","Listed errors only"), ("unknown","Clock unknown"), ("none","No turn")]:
    r=report["time"][key]
    out.append(f'| {label} | {r["n"]:,} | {r["newOnly"]} | {r["oldOnly"]} | {r["net"]} | {delta(r["contributionPp"])} |')
section(f"""
In the {report["time"]["bothAbove30"]["n"]:,} games with both turns above 30 seconds, the conditional difference was {delta(report["time"]["bothAbove30"]["differencePp"])} points. The corresponding contribution to the full sample was {delta(report["ampleClockContribution"]["differencePp"])} points.

## Sample and computation

The eight windows yielded 115,588 complete PGNs. Of 70,834 eligible games, 70,055 survived prior-source exclusions. The balanced sample included 2,560 distinct handles and 86,456 plies. The pre-engine screen allowed up to 38,009 turns. Stockfish 18 Lite searched {report["roots"]:,} roots. The comparison used {report["forecastsPerRatedRule"]:,} shared forecasts at actual ratings and the separate fixed-rating check. Native Stockfish 17.1 judged {report["judgments"]:,} distinct selected turns across all controls, reusing judgments for identical choices.

[Decision](README.md) · [Source counts](cells.csv) · [Locked summary](evidence.json) · [Reproduction](REPRODUCE.md)
""")
text = "\n".join(out)+"\n"
(HERE/"TABLES.md").write_text(text)
