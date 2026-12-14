"""Prequential opening decisions with aggregate-only output."""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import time
import numpy as np
from sklearn.linear_model import LogisticRegression
from source import parse

TRAIN = 14
METHODS = ("pool", "last", "counts", "last_four", "half_life_7", "other_positions")
PLAN_METHODS = ("pool", "last_any", "residual", "residual_other")


def elo(rating):
    return 0 if rating < 1400 else 1 if rating < 1700 else 2


def rnd(x):
    return round(float(x), 6)


class Scores:
    def __init__(self, methods):
        self.methods = methods
        self.by_group = defaultdict(dict)

    def add(self, groups, user, pobs, hits):
        k = len(self.methods)
        scores = np.asarray([1] + hits + [-math.log2(max(v, 1e-12)) for v in pobs]
                            + [(1 - v) ** 2 for v in pobs], dtype="float64")
        for group in groups:
            rows = self.by_group[group]
            if user not in rows:
                rows[user] = np.zeros(3 * k + 1)
            rows[user] += scores

    def results(self, binary=False):
        result = {}
        k = len(self.methods)
        for group, rows in self.by_group.items():
            data = np.stack(list(rows.values()))
            n, g = int(data[:, 0].sum()), len(data)
            pooled = data.sum(0) / n
            macro = (data / data[:, 0:1]).mean(0)
            out = {"opportunities": n, "accounts": g, "models": {}}

            def paired_ci(delta):
                mu = delta.sum() / n
                v = delta - mu * data[:, 0]
                half = 1.96 * math.sqrt(g / max(g-1, 1) * (v @ v)) / n
                return [rnd(mu - half), rnd(mu + half)]

            for j, label in enumerate(self.methods):
                item = {
                    "top1": rnd(pooled[j+1]), "bits": rnd(pooled[k+j+1]),
                    "mean_account_top1": rnd(macro[j+1]),
                    "mean_account_bits": rnd(macro[k+j+1]),
                    "accuracy_gain95": paired_ci(data[:, j+1] - data[:, 1]),
                    "bits_saved95": paired_ci(data[:, k+1] - data[:, k+j+1])
                }
                if binary:
                    item["brier"] = rnd(pooled[2*k+j+1])
                    item["brier_saved95"] = paired_ci(data[:, 2*k+1] - data[:, 2*k+j+1])
                out["models"][label] = item
            result[group] = out
        return result


class Population:
    def __init__(self, history, positions):
        self.pos = positions
        self.phase = defaultdict(Counter)
        self.board = defaultdict(Counter)
        self.cell = defaultdict(Counter)
        self.cache = {}
        for day in range(1, TRAIN+1):
            for _, side, rating, pace, pos1, move1, pos4, move4, _ in history[day]:
                for turn, board, move in ((1, pos1, move1), (4, pos4, move4)):
                    self.phase[side, turn][move] += 1
                    self.board[board][move] += 1
                    self.cell[board, elo(rating), pace][move] += 1

    def get(self, pos, rating, pace, side, turn):
        key = pos, elo(rating), pace
        if key not in self.cache:
            legal = self.pos.legal[pos]
            g, local, cell = self.phase[side, turn], self.board[pos], self.cell[key]
            low = {m: g[m] + 1 for m in legal}
            d, b, c = sum(low.values()), sum(local.values()) + 4, sum(cell.values()) + 20
            base = {m: (cell[m] + 20 * (local[m] + 4 * low[m] / d) / b) / c for m in legal}
            self.cache[key] = (base, max(base, key=base.get))
        return self.cache[key]


class Personal:
    def __init__(self):
        self.counts = Counter()
        self.last = []
        self.dcounts = Counter()
        self.day = 0
        self.n = 0

    def decay(self, today):
        if self.day != today:
            factor = 2 ** ((self.day - today) / 7)
            for m in self.dcounts:
                self.dcounts[m] *= factor
            self.day = today

    def remember(self, today, move):
        self.decay(today)
        self.n += 1
        self.counts[move] += 1
        self.dcounts[move] += 1
        self.last = self.last[-3:] + [move]


def add_prior(base, best, counts, actual):
    # All supplied candidates are legal in the current position.
    s = sum(counts.values())
    top = best
    threshold = 4 * base[top] + counts.get(top, 0)
    for m, n in counts.items():
        score = 4 * base[m] + n
        if score > threshold or (score == threshold and m < top):
            top = m
            threshold = score
    return (4 * base[actual] + counts.get(actual, 0)) / (s + 4), int(top == actual)


def evaluate_moves(history, positions):
    base = Population(history, positions)
    exact = defaultdict(Personal)
    across = defaultdict(Counter)
    scores = Scores(METHODS)
    for day in range(1, 32):
        if day > TRAIN:
            for user, side, rating, pace, pos1, move1, pos4, move4, _ in history[day]:
                for turn, pos, move in ((1, pos1, move1), (4, pos4, move4)):
                    pool, top = base.get(pos, rating, pace, side, turn)
                    record = exact.get((user, pos))
                    n = 0 if record is None else record.n
                    other = across[user, side, turn]
                    pmf = [(pool[move], int(top == move))]
                    if record:
                        record.decay(day)
                        previous = record.last[-1]
                        pmf.append((.65 * (move == previous) + .35 * pool[move], int(move == previous)))
                        for hist in (record.counts, Counter(record.last), record.dcounts):
                            pmf.append(add_prior(pool, top, hist, move))
                        legal_other = {m: c - record.counts[m] for m, c in other.items()
                                       if m in pool and c > record.counts[m]}
                    else:
                        pmf += pmf * 4
                        legal_other = {m: c for m, c in other.items() if m in pool}
                    pmf.append(add_prior(pool, top, legal_other, move))
                    prefix = "turn" + str(turn)
                    band = "cold" if not n else "repeat"
                    groups = [prefix + "/all", prefix + "/" + band]
                    if n:
                        groups.append(prefix + "/prior_" + ("1" if n == 1 else "2_to_4" if n < 5 else "5plus"))
                        groups.append(prefix + "/repeat_elo" + str(elo(rating)))
                    elif turn == 4 and sum(other.values()) >= 4:
                        groups.append(prefix + "/new_with_history")
                        groups.append(prefix + "/new_with_history_elo" + str(elo(rating)))
                    scores.add(groups, user, [p for p, _ in pmf], [hit for _, hit in pmf])
        # An entire day is frozen before replay. No concurrent game can supply its own label.
        for user, side, rating, pace, pos1, move1, pos4, move4, _ in history[day]:
            for turn, pos, move in ((1, pos1, move1), (4, pos4, move4)):
                exact[user, pos].remember(day, move)
                across[user, side, turn][move] += 1
    return scores.results()


def evaluate_castling(history, positions):
    events = [(day, user, side, rating, pace, pos, castle)
              for day in range(1, 32)
              for user, side, rating, pace, _, _, pos, _, castle in history[day] if castle is not None]
    features = np.frombuffer(b"".join(positions.features[pos] for *_, pos, label in events),
                             dtype=np.uint8).reshape((len(events), -1))
    static = np.asarray([(side, (rating - 1500) / 400, pace == 0, pace == 1, pace == 2)
                         for day, user, side, rating, pace, pos, label in events], dtype="float64")
    x = np.column_stack([features, static])
    y = np.array([label for *_, label in events])
    cut = sum(day <= TRAIN for day, *_ in events)
    model = LogisticRegression(C=1, max_iter=500, solver="liblinear", random_state=31)
    model.fit(x[:cut], y[:cut])
    p = model.predict_proba(x)[:, 1]
    by_side = defaultdict(lambda: [0, 0., 0])
    by_pos = defaultdict(lambda: [0, 0.])
    scores = Scores(PLAN_METHODS)
    start = 0
    for day in range(1, 32):
        end = start
        while end < len(events) and events[end][0] == day:
            end += 1
        if day > TRAIN:
            for i in range(start, end):
                _, user, side, rating, pace, pos, label = events[i]
                n, residual, last = by_side[user, side]
                same, identical_residual = by_pos[user, pos]
                base = float(p[i])
                latest = .65 * last + .35 * base if n else base
                own = base + residual / (n + 8)
                transfer = base + (residual - identical_residual) / (n - same + 8)
                pmf = [min(.99, max(.01, v)) for v in (base, latest, own, transfer)]
                groups = ["all", "repeat" if same else "new"]
                if not same and n >= 4:
                    groups.append("new_with_history")
                    groups.append("new_with_history_elo" + str(elo(rating)))
                if not same and n >= 20:
                    groups.append("new_with_20")
                scores.add(groups, user, [v if label else 1 - v for v in pmf],
                           [int((v >= .5) == label) for v in pmf])
        for i in range(start, end):
            _, user, side, rating, pace, pos, label = events[i]
            personal = by_side[user, side]
            personal[0] += 1
            personal[1] += label - p[i]
            personal[2] = label
            same = by_pos[user, pos]
            same[0] += 1
            same[1] += label - p[i]
        start = end
    return {"training_opportunities": cut, "test_base_rate": rnd(y[cut:].mean()),
            "groups": scores.results(binary=True)}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=Path("forecast-results.json"))
    args = p.parse_args()
    start = time.perf_counter()
    history, positions, source = parse()
    print("Parsed", source, flush=True)
    timing = {"parse": round(time.perf_counter() - start, 2)}
    start = time.perf_counter()
    moves = evaluate_moves(history, positions)
    for group in ["turn1/repeat", "turn4/repeat", "turn4/new_with_history"]:
        print(group, moves[group]["opportunities"],
              [(k, v["top1"], v["bits"]) for k, v in moves[group]["models"].items()], flush=True)
    timing["moves"] = round(time.perf_counter() - start, 2)
    start = time.perf_counter()
    castle = evaluate_castling(history, positions)
    print("Castle", castle["groups"]["new_with_history"], flush=True)
    timing["castle"] = round(time.perf_counter() - start, 2)
    results = {"source": source, "seconds": timing, "moves": moves, "castling": castle}
    args.out.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
