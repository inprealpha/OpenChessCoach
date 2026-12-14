"""Exploratory partial credit for probability on moves missing from the list."""

from collections import defaultdict
from statistics import mean

NAMES = ("listed", "model", "blend", "personalBlend")


def fit(blocks):
    """Estimate a single mixture weight on the first eight development games."""
    training = []
    personal = defaultdict(list)
    for seq in blocks:
        for x in seq:
            if x.game >= 8 or not x.own_new or not x.v or x.extra["covered"]:
                continue
            if x.player < 16:
                training.append(x.label[0])
            else:
                personal[x.player].append(x.label[0])
    pooled = mean(training)
    for seq in blocks:
        for x in seq:
            if not x.test:
                continue
            prev = personal[x.player]
            local = (sum(prev) + 12 * pooled) / (len(prev) + 12)
            for name, weight in (("blend", pooled), ("personalBlend", local)):
                x.v[name] = x.v["listed"] + weight * x.v["missing"]
                assert -1e-12 <= x.v[name] <= 1 + 1e-12
    return dict(
        training=len(training),
        errors=sum(training),
        personalHistory=sum(len(v) for v in personal.values()),
    )


def evaluate(groups):
    """Equal weight per test account, pairing different scores on identical turns."""

    def average(fn):
        return round(mean(mean(fn(x) for x in seq) for seq in groups), 8)

    output = dict(fields=NAMES, meanScore=[average(lambda x, k=k: x.v[k]) for k in NAMES])
    for name, field in [("D10", "label"), ("SF17", "ref")]:
        output[name] = dict(
            rate=average(lambda x, field=field: getattr(x, field)[0]),
            brier=sorted(
                [
                    [round(mean((x.v[k] - getattr(x, field)[0]) ** 2 for x in seq), 8) for k in NAMES]
                    for seq in groups
                ]
            ),
        )
    return output
