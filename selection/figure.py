"""A portable paired-interval plot. No drawing libraries or external resources."""

from html import escape
from math import ceil, floor


def contrasts(data, interval):
    """Each comparison uses the same games, judge and input depth on both sides."""
    pairs = data["single"]["comparisons"]
    lines = []
    for group, name, judge, key in [
        (0, "Depth 10", "D10", "warm-cheap"),
        (0, "Depth 14", "D14", "warm-cheap"),
        (0, "Stockfish 17.1", "SF17", "warm-cheap"),
        (1, "Depth 14", "Self14", "warm14-cheap14"),
        (1, "Stockfish 17.1", "SF17", "warm14-cheap14"),
    ]:
        row = pairs[judge][key]
        lines.append((group, name, row["n"], *interval(row["error"])))
    return plot(lines)


def plot(rows):
    low = min(-5, 5 * floor(min(r[4] for r in rows) / 5))
    high = max(30, 5 * ceil(max(r[5] for r in rows) / 5))
    y_last = 207 + 44 * (len(rows) - 1)
    height = y_last + 110
    left, right = 278, 773
    dark, faint = "#142d3b", "#4d6271"
    colors = ["#0a7161", "#324eb4"]

    def x(v):
        return left + (v - low) * (right - left) / (high - low)

    def label(y, x, text, size, fill=dark, *, anchor="start", bold=False):
        weight = "bold" if bold else "normal"
        svg.append(
            f'<text x="{x:.2f}" y="{y}" font-size="{size}" fill="{fill}" '
            f'font-weight="{weight}" text-anchor="{anchor}">{escape(text)}</text>'
        )

    def segment(x1, y1, x2, y2, color, width=1):
        svg.append(
            f'<line x1="{x1:.2f}" y1="{y1}" x2="{x2:.2f}" y2="{y2}" '
            f'stroke="{color}" stroke-width="{width}"/>'
        )

    def value(v, signed=False):
        return format(v, "+.1f" if signed else ".1f").replace("-", "−")

    title = "Extra recorded errors found with up to four forecasts"
    description = "Paired differences in percentage points, followed by 95% bootstrap intervals. "
    description += " ".join(
        f"Depth {10 if group == 0 else 14} choices, {name} grades, {n} games, "
        f"{m:.1f} points, {lo:.1f} to {hi:.1f}."
        for group, name, n, m, lo, hi in rows
    )
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc" '
        f'viewBox="0 0 1080 {height}" width="1080" height="{height}">',
        f'<title id="title">{title}</title>',
        f'<desc id="desc">{escape(description)}</desc>',
        f'<rect width="1080" height="{height}" fill="#ffffff"/>',
        '<g font-family="DejaVu Sans, Arial, sans-serif">',
    ]
    label(42, 24, title, 29, bold=True)
    n = {r[2] for r in rows}
    games = str(next(iter(n))) if len(n) == 1 else "Paired"
    label(
        76,
        24,
        games + " games   ·   One turn per game   ·   Compared with the smallest sound fraction alone",
        19,
        faint,
    )
    segment(24, 96, 1056, 96, "#c4d1d6")
    label(126, 24, "D10 choices", 20, colors[0], bold=True)
    label(126, 1056, "Change     [95% interval]", 18, faint, anchor="end")
    for tick in range((low + 4) // 5 * 5, high + 1, 5):
        if tick % 10 and tick != low:
            continue
        emphasis = tick == 0
        segment(
            x(tick),
            139,
            x(tick),
            y_last + 21,
            "#677984" if emphasis else "#dae4e8",
            2 if emphasis else 1,
        )
        tick_text = f"{tick:+}" if tick else "0"
        label(y_last + 48, x(tick), tick_text.replace("-", "−"), 17, faint, anchor="middle")
    for i, (group, name, _, m, lo, hi) in enumerate(rows):
        y = 159 + 44 * i + 48 * group
        if group and rows[i - 1][0] != group:
            label(y - 34, 24, "D14 choices", 20, colors[group], bold=True)
        color = colors[group]
        label(y + 7, 36, name + " grades", 19)
        segment(x(lo), y, x(hi), y, color, 4)
        for bound in (lo, hi):
            segment(x(bound), y - 7, x(bound), y + 7, color, 2)
        svg.append(
            f'<circle cx="{x(m):.2f}" cy="{y}" r="8" fill="{color}" stroke="white" stroke-width="1.5"/>'
        )
        label(y + 7, 897, value(m, True), 22, color, anchor="end", bold=True)
        label(y + 7, 1056, f"[{value(lo)}, {value(hi)}]", 19, anchor="end")
    label(
        y_last + 88,
        24,
        "Differences in percentage points. Lines show paired bootstrap intervals across games.",
        18,
        faint,
    )
    return "\n".join(svg + ["</g>", "</svg>"]) + "\n"
