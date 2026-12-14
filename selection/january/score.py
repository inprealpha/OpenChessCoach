"""Check and regenerate the January study tables with the Python standard library."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

from collect import METHODS, PAIRS, fingerprint

ROOT = Path(__file__).resolve().parent
NAMES = {
    "uniform": "Seeded uniform",
    "share": "Smallest sound fraction",
    "listed": "Listed errors",
    "weighted": "Listed plus 484/889 of unlisted",
    "all": "Listed plus all unlisted",
    "matched": "Partial weight with listed-call budget",
    "flatListed": "Listed at 1500",
    "flatWeighted": "Partial weight at 1500",
}
SHORT = {
    "uniform": "Uniform",
    "share": "Fraction",
    "listed": "Listed",
    "weighted": "Weighted",
    "all": "Inclusive",
    "matched": "Matched",
    "flatListed": "Listed at 1500",
    "flatWeighted": "Weighted at 1500",
}
BANDS = ("Below 1200", "1200–1499", "1500–1799", "1800 and up")


def multiply(a, b):
    """Multiply integer polynomials with nonnegative coefficients."""
    out = [0] * (len(a) + len(b) - 1)
    for j, x in enumerate(a):
        if x:
            for i, y in enumerate(b):
                out[j + i] += x * y
    return out


def interval(rows):
    """Exact paired bootstrap, with the same number of draws in each stratum.

    To speed up multiplication, group one draw per band into a block and
    repeat the block n times. Exponent j represents a gain of j minus N games.
    """
    n = sum(rows[0])
    N = n * len(rows)
    block = [1]
    for wins, ties, losses in rows:
        assert wins + ties + losses == n
        block = multiply(block, [losses, ties, wins])
    mass = [1]
    for _ in range(n):
        mass = multiply(mass, block)
    denom = n**N
    assert sum(mass) == denom and len(mass) == 2 * N + 1
    delta = sum(w - loss for w, _, loss in rows)
    assert sum(x * (i - N) for i, x in enumerate(mass)) == delta * denom

    def pct(k):
        cum = 0
        for i, x in enumerate(mass):
            cum += x
            if 40 * cum >= k * denom:
                return (i - N) * 100 / N
        raise ValueError("Invalid probability distribution")

    return delta * 100 / N, pct(1), pct(39)


def confirm(data):
    assert data["run"]["stamp"] == fingerprint()[1]
    assert data["siteCounts"] == [2082, 23703, 37824, 5717]
    assert set(data["methods"]) == set(METHODS)
    assert set(data["pairs"]) == {a + "-" + b for a, b in PAIRS}
    assert len(data["coverage"]) == 4
    assert sum(r["roots"] for r in data["coverage"]) <= 21116
    for i, group in enumerate(data["coverage"]):
        assert group["games"] == 192
        assert 0 <= group["available"] <= 192
        assert 0 <= group["callsListed"] <= group["callsWeighted"] <= 4 * group["available"]
        assert group["callsWeighted"] <= group["eligible"] <= group["roots"]
        assert group["available"] <= group["labeled"] <= group["eligible"]
        for rows in data["methods"].values():
            assert len(rows) == 4
            r = rows[i]
            assert 0 <= r["severe"] <= r["errors"] <= group["available"]
            assert 0 <= r["lossSum"] <= group["available"]
            assert 0 <= r["outsideErrors"] <= r["outside"] <= group["available"]
            assert 0 <= r["errors"] - r["outsideErrors"] <= group["available"] - r["outside"]
        for a, b in PAIRS:
            rows = data["pairs"][a + "-" + b]
            assert len(rows) == 4
            item = rows[i]
            assert 0 <= item["same"] <= group["available"]
            for k in ("errors", "severe"):
                wins, ties, losses = item[k]
                assert min(wins, ties, losses) >= 0 and wins + ties + losses == 192
                assert ties >= item["same"] + (192 - group["available"])
                assert wins - losses == data["methods"][a][i][k] - data["methods"][b][i][k]


def decision(data):
    estimates = {
        k: interval([x[k] for x in data["pairs"]["weighted-listed"]]) for k in ("errors", "severe")
    }
    effect, lower, _ = estimates["errors"]
    return estimates, effect >= 3 and lower > 0 and estimates["severe"][1] > -3


def render(data):
    text = []

    def say(words):
        text.extend([words, ""])

    def table(header, body):
        def row(values):
            return "| " + " | ".join(str(x) for x in values) + " |"

        text.extend([row(header), row(["---"] + ["---:"] * (len(header) - 1))])
        text.extend(row(vals) for vals in body)
        text.append("")

    def total(rows, k):
        return sum(x[k] for x in rows)

    def rate(number):
        return f"{number / 768:.1%}"

    cov = data["coverage"]

    def summary(k):
        return total(cov, k)

    def count(method, k):
        return total(data["methods"][method], k)

    def diff(rows, k):
        return sum(z[k][0] - z[k][2] for z in rows) * 100 / 768

    def pair_counts(rows, k):
        return [sum(z[k][i] for z in rows) for i in (0, 2)]

    def indexed_share(key):
        counts = data["siteCounts"]
        rows = data["pairs"]["weighted-listed"]
        return (
            sum(w * (z[key][0] - z[key][2]) / 192 for w, z in zip(counts, rows, strict=True))
            * 100
            / sum(counts)
        )

    estimates, passed = decision(data)
    main = data["pairs"]["weighted-listed"]
    say("# January 2013 · numerical appendix")
    say(
        "Generated by [score.py](score.py) from [aggregate evidence](evidence.json). The [protocol](frozen/PROTOCOL.md) fixes the comparison, source and thresholds. See the [chapter](README.md) for interpretation."
    )
    say("## Primary paired test")
    say(
        "Weighted adds 484/889 of the unlisted probability to the probability of listed errors. Listed counts only the latter. All 768 game assignments count, including any with no qualifying turn. Wins and losses refer to error discovery, independent of the game result. Differences and equal-band paired bootstrap intervals are in percentage points."
    )
    table(
        ["Outcome", "Weighted", "Listed", "Wins", "Losses", "Change", "95% interval"],
        [
            [
                title,
                count("weighted", k),
                count("listed", k),
                *pair_counts(main, k),
                f"{m:+.2f}",
                f"[{lo:+.2f}, {hi:+.2f}]",
            ]
            for title, k in [("Inaccuracy or worse", "errors"), ("Mistake or worse", "severe")]
            for m, lo, hi in [estimates[k]]
        ],
    )
    result = "met" if passed else "did not meet"
    say(
        f"The comparison **{result}** the prespecified decision criteria. These require an error gain of at least 3 points, a positive lower bound and a severe-error lower bound above −3 points. Decisions use unrounded estimates. The rules selected the same turn in {total(main, 'same')} games."
    )
    say("## Coverage and cost")
    say(
        "The 768 games have 1,536 distinct handles and 48,608 plies. The table separates positions sent for a depth-14 search, reviewed turns passing all filters and distinct selected turns sent for native grading. Calls count logical Maia predictions per rule. The runner shares them across rules."
    )
    table(
        [
            "Rating band",
            "Games",
            "Available",
            "Roots",
            "Eligible",
            "Listed calls",
            "Weighted calls",
            "Graded turns",
        ],
        [
            [
                name,
                *[
                    r[k]
                    for k in (
                        "games",
                        "available",
                        "roots",
                        "eligible",
                        "callsListed",
                        "callsWeighted",
                        "labeled",
                    )
                ],
            ]
            for name, r in zip(BANDS, cov, strict=True)
        ]
        + [
            [
                "Total",
                *[
                    summary(k)
                    for k in (
                        "games",
                        "available",
                        "roots",
                        "eligible",
                        "callsListed",
                        "callsWeighted",
                        "labeled",
                    )
                ],
            ]
        ],
    )
    say("## Alternative rules")
    say(
        "Errors include Inaccuracy, Mistake or Blunder. Severe includes the last two. Loss is mean engine chance lost per assigned game in percentage points, using zero when no turn was selected. Outside counts recorded moves absent from the saved list. Judgments use native Stockfish 17.1 at 180,000 nodes."
    )
    table(
        ["Rule", "Errors", "Rate", "Severe", "Rate", "Loss", "Outside", "Outside errors"],
        [
            [
                NAMES[k],
                count(k, "errors"),
                rate(count(k, "errors")),
                count(k, "severe"),
                rate(count(k, "severe")),
                f"{100 * count(k, 'lossSum') / 768:.2f}",
                count(k, "outside"),
                count(k, "outsideErrors"),
            ]
            for k in METHODS
        ],
    )
    say(
        "Each row subtracts the second method from the first. Wins and losses use the Inaccuracy boundary. All comparisons below are descriptive. Matched skips forecasts at any turn with no listed errors. Inclusive adds all unlisted probability. The 1500 rows use 1500 for both players."
    )
    table(
        ["Comparison", "Same", "Wins", "Losses", "Error Δ", "Severe Δ"],
        [
            [
                SHORT[a] + " vs " + SHORT[b],
                total(rows, "same"),
                *pair_counts(rows, "errors"),
                f"{diff(rows, 'errors'):+.2f}",
                f"{diff(rows, 'severe'):+.2f}",
            ]
            for a, b in PAIRS[1:]
            for rows in [data["pairs"][a + "-" + b]]
        ],
    )
    say("## Profile sensitivity")
    say(
        "The protocol included a fixed-1500 comparison. A metadata check after freezing the plan, before receiving results, "
        "found that the historical event tags say Classical even though the clocks meet the modern rapid rule. "
        "A blank profile falls back to 1500 for these tags. The intervals here are descriptive and leave the primary test unchanged."
    )
    flat = data["pairs"]["flatWeighted-flatListed"]
    table(
        ["Outcome", "Weighted at 1500", "Listed at 1500", "Wins", "Losses", "Change", "95% interval"],
        [
            [
                title,
                count("flatWeighted", k),
                count("flatListed", k),
                *pair_counts(flat, k),
                f"{m:+.2f}",
                f"[{lo:+.2f}, {hi:+.2f}]",
            ]
            for title, k in [("Inaccuracy or worse", "errors"), ("Mistake or worse", "severe")]
            for m, lo, hi in [interval([r[k] for r in flat])]
        ],
    )
    say("## Sensitivity to the rating mix")
    say(
        "Each band has 192 focal players. The primary comparison weights bands equally. The site proxy applies the same paired differences to all eligible game sides in this source before selecting one game per username."
    )
    table(
        ["Band", "Game sides", "Weighted errors", "Listed errors", "Error Δ", "Severe Δ"],
        [
            [
                label,
                f"{data['siteCounts'][i]:,}",
                data["methods"]["weighted"][i]["errors"],
                data["methods"]["listed"][i]["errors"],
                *[f"{100 * (main[i][k][0] - main[i][k][2]) / 192:+.2f}" for k in ("errors", "severe")],
            ]
            for i, label in enumerate(BANDS)
        ],
    )
    say(
        f"The site proxy gives {indexed_share('errors'):+.2f} points for errors and {indexed_share('severe'):+.2f} points for severe errors. This changes only the rating distribution. Username selection, era and the opportunity to play more games still limit generalization."
    )
    return "\n".join(text).rstrip() + "\n"


def check_hashes():
    for line in (ROOT / "SHA256SUMS").read_text().splitlines():
        digest, name = line.split("  ", 1)
        if digest != sha256((ROOT / name).read_bytes()).hexdigest():
            raise SystemExit("Digest mismatch for " + name)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Enable assertions")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--evidence", type=Path, default=ROOT / "evidence.json")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.check:
        check_hashes()
    d = json.loads(args.evidence.read_text())
    confirm(d)
    table_text = render(d)
    if args.check:
        if table_text != (ROOT / "TABLES.md").read_text():
            raise SystemExit("January tables differ")
        print("Verified the January file digests, run stamp, aggregate counts, decision and tables.")
    else:
        print(table_text, end="")
