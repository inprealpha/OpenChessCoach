"""Exploratory response to a failed transfer test. Uses identical active evidence at fixed cost."""

from statistics import mean
import json
from coach import PRIOR, normalize, predictions, probability, revise
from simulate import BOTS, TEST, participant, study

SCOPES = ("fixed", "global", "colour", "pawn", "capture", "check")
PRIOR_SCOPE = (0.15, 0.55, 0.075, 0.075, 0.075, 0.075)


def contexts(t):
    return (None, None, t.turn, t.defender_role == 1, t.takes, t.check)


class Scoped:
    """Competing partitions. Unseen branches use the population prior."""

    def __init__(self, evidence):
        self.cells = {}
        self.weights = PRIOR_SCOPE
        for t, y in evidence:
            q = predictions(t)
            scores = []
            for i, k in enumerate(contexts(t)):
                weight = self.cells.get((i, k), PRIOR)
                z = probability(weight, q)
                scores.append(z if y else 1 - z)
                if i > 0:
                    self.cells[i, k] = revise(weight, q, y)
            self.weights = normalize([w * p for w, p in zip(self.weights, scores)])

    def predict(self, t):
        q = predictions(t)
        return sum(
            self.weights[i] * probability(self.cells.get((i, k), PRIOR), q)
            for i, k in enumerate(contexts(t))
        )


def evaluate(reps=48):
    results = {}
    for group, bots in [
        ("original", BOTS),
        ("known_split", ("pawns", "changes")),
        ("unmodeled_split", ("wing", "phase")),
    ]:
        rows = []
        for j, bot in enumerate(bots):
            for i in range(reps):
                seed = 547881 + 1431 * j + i
                answers = participant(bot, seed)
                m = list(study(answers, seed + 473, True, 12))[-1]
                model = Scoped(m.before(0))
                original = m.belief(0)
                row = {"prior": 0.0, "global": 0.0, "scoped": 0.0}
                for t in TEST:
                    q = predictions(t)
                    for name, p in [
                        ("prior", probability(PRIOR, q)),
                        ("global", probability(original, q)),
                        ("scoped", model.predict(t)),
                    ]:
                        row[name] += (p - answers[t]) ** 2 / len(TEST)
                rows.append(row)
        results[group] = dict(
            n=len(rows), brier={k: round(mean(r[k] for r in rows), 6) for k in rows[0]}
        )
    return results


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
