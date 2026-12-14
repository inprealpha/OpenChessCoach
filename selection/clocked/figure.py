"""Render the three planned paired contrasts directly from the locked summary."""
import json
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

HERE = Path(__file__).resolve().parent
results = json.loads((HERE / "evidence.json").read_text())


def number(x):
    return str(Decimal(str(x)).quantize(Decimal(".01"), rounding=ROUND_HALF_UP))


def pos(x):
    return 282 + 68*x


parts = ['''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 368" role="img" aria-labelledby="title description">
<title id="title">Additional recorded errors found per 100 games</title>
<desc id="description">Half credit compared with the listed-error rule on 1,280 paired games. All three paired 95 percent intervals are above zero. The last row counts only gains and losses where both choices had over 30 seconds left, retaining the full denominator.</desc>
<rect width="1080" height="368" fill="#ffffff"/>
<g font-family="DejaVu Sans, Arial, sans-serif" fill="#163045">
<text x="20" y="35" font-size="25" font-weight="bold">Additional errors found per 100 games</text>
<text x="20" y="65" font-size="17">Half credit compared with listed errors alone across 1,280 paired games</text>
<text x="818" y="102" font-size="15" fill="#4b6473">Gain and 95% interval</text>''']
for n in range(8):
    x = pos(n)
    color = "#607a87" if n == 0 else "#dce5e9"
    parts.append(f'<path d="M{x} 116 V292" stroke="{color}" stroke-width="1.5"/>')
    parts.append(f'<text x="{x}" y="102" text-anchor="middle" font-size="16" fill="#4b6473">{n}</text>')
for i,(label,key,color) in enumerate([
        ("Any error", "primary", "#007365"),
        ("Severe error", "severe", "#225586"),
        ("Both turns over 30 s*", "ampleClockContribution", "#615485")]):
    row = results[key]
    estimate = row["differencePp"]
    lower, upper = row["intervalPp"]
    y = 142 + i*62
    parts.append(f'<text x="20" y="{y+6}" font-size="17" font-weight="bold">{label}</text>')
    parts.append(f'<path d="M{pos(lower)} {y} H{pos(upper)}" fill="none" stroke="{color}" stroke-width="5" stroke-linecap="round"/>')
    parts.append(f'<circle cx="{pos(estimate)}" cy="{y}" r="9" stroke="white" stroke-width="2" fill="{color}"/>')
    parts.append(f'<text x="818" y="{y+6}" font-weight="bold" font-size="19" fill="{color}">+{number(estimate)}</text>')
    parts.append(f'<text x="906" y="{y+6}" font-size="18">{number(lower)} to {number(upper)}</text>')
parts.append('''<path d="M20 311 H1060" stroke="#dce5e9"/>
<text x="20" y="341" font-size="15" fill="#4b6473">* Counts the contribution from pairs above 30 seconds on both turns, keeping all 1,280 games in the denominator.</text>
</g></svg>''')
(HERE / "gains.svg").write_text("\n".join(parts)+"\n")
