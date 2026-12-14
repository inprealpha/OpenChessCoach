"""Synthetic diagnostic study. The bots are board readers, not observed human subjects."""

from functools import lru_cache
import json, math, random
from statistics import mean
import chess
from coach import (
    Event,
    Memory,
    PRIOR,
    predictions,
    probability,
    rank,
    paired_boards,
    assess_display,
)
from positions import load, ROOT
from historical import interval, scores, summary

ROWS = load()
POOL = [t for t in ROWS if t.split == "pool"]
TEST = [t for t in ROWS if t.split == "test"]
BOTS = ("legal", "old_flag", "old_line", "new_flag", "miss_pin", "miss_check")
STRESS = ("pawns", "changes", "chance", "yes", "no")
BUDGETS = (4, 8, 12, 18)


@lru_cache(maxsize=4096)
def policy(bot, t, after=False):
    # Independent executable heuristics. Nothing here consumes coach weights or the trial class.
    b = chess.Board(t.fen)
    d = chess.parse_square(t.defender)
    c = b.copy()
    c.push_uci(t.move)
    reply = chess.Move.from_uci(t.reply)
    legal = reply in c.legal_moves
    sees_other = any(s != reply.to_square for s in c.checkers())
    if bot == "legal" or (after and bot in ("old_flag", "old_line")):
        return legal
    if bot == "old_flag" or bot == "sticky":
        return not sees_other and not b.is_pinned(c.turn, d)
    if bot == "old_line":
        return not sees_other and reply.to_square in b.pin(c.turn, d)
    if bot == "new_flag":
        return not sees_other and not c.is_pinned(c.turn, d)
    if bot == "miss_pin":
        return not sees_other
    if bot == "miss_check":
        return reply.to_square in c.pin(c.turn, d)
    if bot == "yes":
        return c.is_pseudo_legal(reply)
    if bot == "no":
        return False
    if bot == "chance":
        return None
    if bot == "pawns":
        return legal if c.piece_type_at(d) != chess.PAWN else policy("old_flag", t)
    if bot == "wing":
        return policy("old_flag" if chess.square_file(d) < 4 else "new_flag", t)
    if bot == "phase":
        return policy("old_flag" if b.fullmove_number < 20 else "new_flag", t)
    if bot == "changes":
        return policy("old_flag" if c.turn else "new_flag", t)
    raise ValueError(bot)


def participant(bot, seed):
    r = random.Random(seed)
    error = r.uniform(0.06, 0.20)
    answers = {}
    for t in ROWS:
        decision = policy(bot, t)
        draw = r.random()
        answers[t] = draw < 0.5 if decision is None else (decision != (draw < error))
    return answers


def study(answers, seed, active, steps=18):
    r = random.Random(seed)
    memory = Memory(ROWS)
    order = r.sample(POOL, steps)
    for i in range(steps):
        t = memory.ask(0, r) if active else order[i]
        memory.record(Event(0, "before", t.id, answers[t]))
        yield memory


def distance(a, b):
    # Explicit semantic descriptors, including answer direction. No embeddings or free text.
    return (
        2 * (a.old != b.old)
        + 2 * (a.new != b.new)
        + 2 * (a.yes != b.yes)
        + (a.check != b.check)
        + (a.in_old_ray != b.in_old_ray)
        + (a.in_new_ray != b.in_new_ray)
        + 0.5 * (a.role != b.role)
        + 0.5 * (a.defender_role != b.defender_role)
        + 0.5 * (a.takes != b.takes)
        + 0.25 * (a.turn != b.turn)
    )


NEAR = {t: {s: 2 ** (-distance(t, s)) for s in POOL} for t in TEST}


def assessments(memory, answers):
    evidence = memory.before(0)
    w = memory.belief(0)
    top = rank(w)[0]
    global_rate = (3.2 + sum(s.yes == y for s, y in evidence)) / (4 + len(evidence))
    buckets = {}
    for s, y in evidence:
        row = buckets.setdefault(s.kind, [1.6, 2])
        row[0] += s.yes == y
        row[1] += 1
    measures = {}
    for t in TEST:
        local = sorted(
            [(NEAR[t][s], i, int(s.yes == y)) for i, (s, y) in enumerate(evidence)], reverse=True
        )[:4]
        retrieve = (0.8 + sum(x * h for x, _, h in local)) / (1 + sum(x for x, _, h in local))
        pos, n = buckets.get(t.kind, (1.6, 2))
        rates = dict(fixed=0.8, pooled=global_rate, family=pos / n, retrieval=retrieve)
        forecasts = {k: v if t.yes else 1 - v for k, v in rates.items()}
        forecasts["unpersonalized"] = probability(PRIOR, predictions(t))
        forecasts["theories"] = probability(w, predictions(t))
        for name, p in forecasts.items():
            b, l = scores(p, answers[t])
            pair = measures.setdefault(name, [0.0, 0.0])
            pair[0] += b / len(TEST)
            pair[1] += l / len(TEST)
    return dict(
        scores=measures, top=top[0], strong=top[1] >= 0.8, card=memory.preliminary(0) is not None
    )


def aggregate(records):
    data = [r["scores"] for r in records]
    return dict(
        n=len(records),
        scores=summary(data),
        top_recovery=round(mean(r["top"] == r["bot"] for r in records), 4),
        wrong_strong=round(mean(r["strong"] and r["top"] != r["bot"] for r in records), 4),
        card_rate=round(mean(r["card"] for r in records), 4),
    )


def benchmark(reps=48):
    results = {}
    for j, bot in enumerate(BOTS + STRESS):
        for i in range(reps):
            seed = 80731 + 1000 * j + i
            answer = participant(bot, seed)
            for active in (False, True):
                for k, m in enumerate(study(answer, seed + 50391, active), 1):
                    if k not in BUDGETS or (bot in STRESS and k != 12):
                        continue
                    row = assessments(m, answer)
                    row["bot"] = bot
                    results.setdefault((bot in BOTS, k, active), []).append(row)
    full = {}
    for k in BUDGETS:
        active = results[True, k, True]
        passive = results[True, k, False]
        deltas = [
            a["scores"]["theories"][0] - b["scores"]["theories"][0] for a, b in zip(active, passive)
        ]
        full[k] = dict(
            active=aggregate(active),
            random=aggregate(passive),
            active_minus_random=interval(deltas, 1000),
        )
    by_bot = {}
    for bot in BOTS + STRESS:
        group = [r for r in results[bot in BOTS, 12, True] if r["bot"] == bot]
        by_bot[bot] = dict(
            card_rate=round(mean(r["card"] for r in group), 4),
            strong_label=round(mean(r["strong"] for r in group), 4),
            top_recovery=round(mean(r["top"] == bot for r in group), 4) if bot in BOTS else None,
            brier=round(mean(r["scores"]["theories"][0] for r in group), 5),
        )
    mixed = lambda active: summary(
        [r["scores"] for r in results[False, 12, active] if r["bot"] in ("pawns", "changes")]
    )
    return dict(
        in_family=full,
        mixed_active_12=mixed(True),
        mixed_random_12=mixed(False),
        stress_scores_active_12=summary([r["scores"] for r in results[False, 12, True]]),
        stress_scores_random_12=summary([r["scores"] for r in results[False, 12, False]]),
        by_bot_12=by_bot,
    )


def risk(w, answers):
    return sum((probability(w, predictions(t)) - answers[t]) ** 2 for t in TEST) / len(TEST)


def misleading(reps=128):
    table = {}
    for n in (0, 4, 12):
        scores = {name: [] for name in ("ignore", "bounded", "strong")}
        for i in range(reps):
            seed = 1448 + i
            answers = participant("old_flag", seed)
            m = Memory(ROWS)
            m.record(Event(0, "claim", "miss_pin", True))
            for t in random.Random(seed + 88).sample(POOL, n):
                m.record(Event(0, "before", t.id, answers[t]))
            for name in scores:
                scores[name].append(risk(m.belief(0, claims=name), answers))
        table[n] = {k: round(mean(v), 5) for k, v in scores.items()}
    return table


def shift(reps=128):
    results = {}
    for new_policy in ("legal", "old_flag"):
        rows = {"permanent": [], "decayed": [], "reset": []}
        for i in range(reps):
            old = participant("old_flag", 1300 + i)
            new = participant(new_policy, 3700 + i)
            draws = random.Random(881 + i).sample(POOL, 24)
            all_time = Memory(ROWS)
            fresh = Memory(ROWS)
            for t in draws[:20]:
                all_time.record(Event(0, "before", t.id, old[t]))
            for t in draws[20:]:
                for m in (fresh, all_time):
                    m.record(Event(42, "before", t.id, new[t]))
            rows["permanent"].append(risk(all_time.belief(42, half_life=None), new))
            rows["decayed"].append(risk(all_time.belief(42), new))
            rows["reset"].append(risk(fresh.belief(42), new))
        results[new_policy] = {name: round(mean(col), 5) for name, col in rows.items()}
    return results


def display_trial(bot, seed):
    """Two blocks of four disjoint pairs. Exact one-sided paired randomization test."""
    r = random.Random(seed)
    error = r.uniform(0.06, 0.20)
    diffs = []
    for before, after in paired_boards(TEST, r):
        hit_before = (policy(bot, before) == before.yes) != (r.random() < error)
        hit_after = (policy(bot, after, True) == after.yes) != (r.random() < error)
        diffs.append(int(hit_after) - int(hit_before))
    result = assess_display(diffs)
    return result["lift"], result["recommend"]


def crosscheck(reps=96):
    """Separate audit cohort. Verification decisions never enter the fixed forecast benchmark."""
    result = {}
    for j, bot in enumerate(BOTS + STRESS):
        totals = [0, 0, 0, 0, 0]
        for i in range(reps):
            seed = 287713 + 1000 * j + i
            answers = participant(bot, seed)
            stream = study(answers, seed + 112, True, 12)
            for _ in range(12):
                m = next(stream)
            exploratory = Memory(ROWS)
            exploratory.events = m.events.copy()
            totals[0] += m.preliminary(0) is not None
            totals[1] += m.candidate(0)
            exploratory.follow_up(0, lambda t, after: answers[t], random.Random(seed + 1041))
            totals[2] += exploratory.finding(0) is not None
            rng = random.Random(seed + 777)
            unstratified = [
                t
                for kind in ("uncover", "release")
                for t in rng.sample([x for x in TEST if x.kind == kind and not x.in_old_ray], 4)
            ]
            totals[3] += m.candidate(0) and sum(t.yes != answers[t] for t in unstratified) >= 7
            more = random.Random(seed + 9821)
            for _ in range(8):
                t = m.ask(0, more)
                m.record(Event(0, "before", t.id, answers[t]))
            totals[4] += m.preliminary(0) is not None
        result[bot] = dict(
            n=reps,
            direct=totals[0],
            screened=totals[1],
            confirmed=totals[2],
            unstratified=totals[3],
            active20=totals[4],
        )
    return result


def displays(reps=512):
    result = {}
    for bot in ("old_flag", "sticky", "legal"):
        outcomes = [display_trial(bot, 2123 + i) for i in range(reps)]
        result[bot] = dict(
            lift=round(mean(r[0] for r in outcomes), 4),
            recommend=round(mean(r[1] for r in outcomes), 4),
        )
    return result


def delayed(reps=256):
    """Identical assisted history. Only the simulated follow-up response mechanism changes."""
    totals = {name: [] for name in ("persists", "improves")}
    for i in range(reps):
        r = random.Random(i + 1023)
        base = Memory(ROWS)
        for _ in range(12):
            t = base.ask(0, r)
            base.record(Event(0, "before", t.id, policy("old_flag", t)))
        base.follow_up(0, lambda t, after: policy("old_flag", t, after), r, True)
        if not base.effect(0):
            continue
        for name in totals:
            m = Memory(ROWS)
            m.events = base.events.copy()
            noise = random.Random(i + 973)

            def reply(t, after):
                guess = policy("old_flag" if name == "persists" else "legal", t)
                return guess != (noise.random() < 0.12)

            hits = m.transfer(7, reply, random.Random(i + 114))
            w = m.belief(7)
            totals[name].append((hits / 8, w[1] + w[2], m.finding(7) is not None))
    return {
        name: dict(
            n=len(values),
            accuracy=round(mean(x[0] for x in values), 4),
            old_weight=round(mean(x[1] for x in values), 4),
            finding_remains=round(mean(x[2] for x in values), 4),
        )
        for name, values in totals.items()
    }


def trace():
    # Fixed scripted, error-free old-board reader. No search for a lucky seed.
    m = Memory(ROWS)
    r = random.Random(25)
    m.record(Event(0, "claim", "miss_pin", True))
    transcript = []
    for i in range(18):
        t = m.ask(0, r)
        before = m.belief(0)
        y = policy("old_flag", t)
        m.record(Event(0, "before", t.id, y))
        after = m.belief(0)
        transcript.append(
            dict(
                id=t.id,
                source=t.source,
                ply=t.ply,
                kind=t.kind,
                move=t.move,
                reply=t.reply,
                forecast_yes=round(probability(before, predictions(t)), 3),
                answered=y,
                legal=t.yes,
                old_weight=round(after[1] + after[2], 3),
                miss_pin_weight=round(after[4], 3),
            )
        )
        if m.preliminary(0):
            break
    m.follow_up(0, lambda t, after: policy("old_flag", t, after), rng=r, allow_display=True)
    return dict(
        events=transcript, preliminary=m.preliminary(0), verified=m.finding(0), display=m.effect(0)
    )


if __name__ == "__main__":
    print(
        json.dumps(
            dict(
                benchmark=benchmark(),
                crosscheck=crosscheck(),
                claim=misleading(),
                shift=shift(),
                display=displays(),
                delayed=delayed(),
                trace=trace(),
            ),
            indent=2,
        )
    )
