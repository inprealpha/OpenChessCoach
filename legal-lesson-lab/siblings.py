"""Generate and screen legal alternatives from the same two-ply history."""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import chess
import chess.engine

from engine import Engine
from exact import mates, slow_mates
from history import load, replay
from ideas import PLAN_FILE, context, parse_plans, predicates

PLANS = parse_plans(PLAN_FILE.read_text())
ORDERS = ("shuffle", "near", "shallow", "double", "proposal", "hybrid")
BUDGETS = (3500, 18000)
MAX_CHECKS = 3
FLOOR = -120
GAP = 75
PLAUSIBILITY = 200


def classify(b, m):
    c = context(b)
    facts = predicates(c, m, b.gives_check(m))
    return next((k for k in (0, 5) if PLANS[k].match(facts)), None)


def subjects(rows, n=120, test=True):
    ids = set()
    out = []
    for r in rows:
        if not r["y"] or r["p"] in ids or (test and r["d"] < 22):
            continue
        b = replay(r)
        m = b.parse_uci(r["m"])
        k = classify(b, m)
        if k is not None:
            ids.add(r["p"])
            out.append((r, k))
            if len(out) >= n:
                break
    return out


@dataclass
class Branch:
    move: chess.Move
    view: chess.Board
    retains: tuple[chess.Move, ...]
    same_actor: bool
    same_landing: bool
    keep_trade: bool
    keep_attack: bool
    distance: int
    tie: str

    def order(self, k):
        if k == "near_landing":
            return self.distance
        return 0 if getattr(self, k) else 1


def same_check(parent, source, twin, reply):
    """Two matching UCI strings can still describe different chess actions."""
    if reply not in source.legal_moves or reply not in twin.legal_moves:
        return False
    src, dst = reply.from_square, reply.to_square
    # The same opponent piece was already on the source square before
    # their last move. The other side has made the identical capture.
    if parent.piece_at(src) != source.piece_at(src) or source.piece_at(src) != twin.piece_at(src):
        return False
    if source.piece_at(dst) != twin.piece_at(dst):
        return False
    return source.gives_check(reply) and twin.gives_check(reply)


def alternatives(b, m, k, mercy):
    """Only the previous opponent ply varies. No piece edits, color swaps or passes."""
    c = context(b)
    old = c.previous
    parent = c.before
    rows = []
    actual = b.copy()
    actual.push(m)
    for move in parent.legal_moves:
        if move == old:
            continue
        view = parent.copy()
        view.push(move)
        if view.is_check() or m not in view.legal_moves:
            continue
        if view.piece_at(m.to_square) != b.piece_at(m.to_square):
            continue
        if classify(view, m) != k:
            continue
        after = view.copy()
        after.push(m)
        if mates(after, first=True):
            continue
        retain = tuple(q for q in mercy if same_check(parent, actual, after, q))
        trade = parent.is_capture(move) == parent.is_capture(old)
        attack = view.is_attacked_by(not view.turn, m.from_square) == b.is_attacked_by(
            not b.turn, m.from_square
        )
        code = hashlib.sha256((b.fen() + "|" + move.uci()).encode()).hexdigest()
        rows.append(
            Branch(
                move,
                view,
                retain,
                move.from_square == old.from_square,
                move.to_square == old.to_square,
                trade,
                attack,
                chess.square_distance(move.to_square, old.to_square),
                code,
            )
        )
    return rows


def orders(e, parent, pool, plan):
    random = sorted(pool, key=lambda x: x.tie)
    near = sorted(random, key=lambda x: (not x.same_actor, x.distance))
    # The agent asks to preserve the checking continuation if that is possible,
    # so both boards can reveal a response to the same challenge.
    keep = plan.ask == "reply_first"
    proposal = sorted(
        random,
        key=lambda x: ((not x.retains) if keep else False, *(x.order(v) for v in plan.compare)),
    )

    def rank(options, budget):
        if len(options) < 2:
            return options, 0, 0
        t = time.perf_counter()
        scores = e.session.analyse(
            parent.copy(stack=False),
            chess.engine.Limit(nodes=budget),
            root_moves=[x.move for x in options],
            multipv=min(MAX_CHECKS, len(options)),
            game=object(),
        )
        elapsed = time.perf_counter() - t
        nodes = max(a["nodes"] for a in scores)
        lookup = {x.move: x for x in options}
        return [lookup[a["pv"][0]] for a in scores], elapsed, nodes

    shallow, elapsed, nodes = rank(pool, 3500)
    same = [x for x in pool if x.retains]
    matched, extra_s, extra_n = rank(same, 3500)
    hybrid = matched + [x for x in shallow if x not in matched]
    if len(same) >= 2:
        double, double_s, double_n = rank(pool, 7000)
    else:
        double, double_s, double_n = shallow, 0, 0
    sorting = dict(
        shuffle=random, near=near, shallow=shallow, proposal=proposal, hybrid=hybrid, double=double
    )
    costs = Counter(
        shallow_seconds=elapsed,
        shallow_nodes=nodes,
        hybrid_extra_seconds=extra_s,
        hybrid_extra_nodes=extra_n,
        double_separate_seconds=double_s,
        double_separate_nodes=double_n,
    )
    return sorting, costs


def legal_bad(b, m):
    tmp = b.copy()
    tmp.push(m)
    return slow_mates(tmp)


def original(e, b):
    roots = []
    for budget in BUDGETS:
        best = e.read(b, budget)
        if best.value < FLOOR or best.mate is not None:
            return "original_unbalanced", None
        roots.append(best)
    m = b.parse_uci(roots[-1].move)
    low = roots[0] if roots[0].move == m.uci() else e.read(b, BUDGETS[0], m)
    if low.value < FLOOR or roots[0].value - low.value > GAP or legal_bad(b, m):
        return "original_unstable", None
    return "", roots


def screen(e, b, m, parent):
    probes = []
    for budget in BUDGETS:
        best = e.read(b, budget)
        if best.value < FLOOR or best.mate is not None:
            return "sibling_unbalanced", None
        opposed = e.read(parent, budget)
        if opposed.value + best.value > PLAUSIBILITY:
            return "unlikely_previous_move", None
        forced = best if best.move == m.uci() else e.read(b, budget, m)
        if forced.value < FLOOR or forced.mate is not None or best.value - forced.value > GAP:
            return "candidate_unconvincing", None
        probes.append(
            dict(best=best.public(), candidate=forced.public(), previous=opposed.public())
        )
    if legal_bad(b, m):
        return "candidate_allows_mate", None
    return "", probes


def sanitized(r):
    # No identifying headers, exact time, player or archive row identifier.
    return dict(origin=r["origin"], prior=r["prior"], reply=r["prev"][0], capture=r["m"])


def trial(rows, e, n=120, test=True):
    started = time.perf_counter()
    chosen = subjects(rows, n, test)
    roots = Counter()
    counts = {policy: Counter() for policy in ORDERS}
    discarded = {policy: Counter() for policy in ORDERS}
    pairs = {(a, b): Counter() for a in ("proposal", "hybrid") for b in ORDERS if a != b}
    examples = []
    root_times = []
    ordering = Counter()
    for j, (r, k) in enumerate(chosen):
        t = time.perf_counter()
        b = replay(r)
        m = b.parse_uci(r["m"])
        c = context(b)
        harm = legal_bad(b, m)
        if not harm:
            raise ValueError("The source is mislabeled")
        roots[f"H{k + 1}"] += 1
        reason, orig = original(e, b)
        if reason:
            roots[reason] += 1
            continue
        pool = alternatives(b, m, k, harm)
        if not pool:
            roots["no_exact_sibling"] += 1
            continue
        roots["started"] += 1
        roots["pool"] += len(pool)
        roots["can_retain"] += int(any(x.retains for x in pool))
        order, costs = orders(e, c.before, pool, PLANS[k])
        ordering.update(costs)
        observed = {}
        distinct = {}
        for policy, variants in order.items():
            count = counts[policy]
            result = 0
            for v in variants[:MAX_CHECKS]:
                count["calls"] += 1
                if v.move not in distinct:
                    distinct[v.move] = screen(e, v.view, m, c.before)
                rejection, probes = distinct[v.move]
                if rejection:
                    discarded[policy][rejection] += 1
                    continue
                count["accepted"] += 1
                count["preserves_reply"] += int(bool(v.retains))
                count["preserves_actor"] += int(v.same_actor)
                count["balanced"] += int(abs(probes[-1]["candidate"]["cp"]) <= 175)
                result = 2 if v.retains else 1
                record = dict(
                    **sanitized(r),
                    idea=f"H{k + 1}",
                    sibling=v.move.uci(),
                    mate=(v.retains or harm)[0].uci(),
                    retains=bool(v.retains),
                    source=[a.public() for a in orig],
                    sibling_reads=probes,
                    policy=policy,
                    policies=[policy],
                )
                old = next(
                    (
                        ex
                        for ex in examples
                        if all(
                            ex[o] == record[o]
                            for o in ("origin", "prior", "reply", "capture", "sibling")
                        )
                    ),
                    None,
                )
                if old is not None:
                    old["policies"].append(policy)
                else:
                    examples.append(record)
                break
            observed[policy] = result
        for policy, key in pairs:
            for metric, rule in (("usable", 1), ("retains", 2)):
                outcome = (
                    "both"
                    if observed[key] >= rule and observed[policy] >= rule
                    else "baseline"
                    if observed[key] >= rule
                    else "challenger"
                    if observed[policy] >= rule
                    else "neither"
                )
                pairs[(policy, key)][metric + "_" + outcome] += 1
        root_times.append(time.perf_counter() - t)
        if (j + 1) % 20 == 0:
            print(f"{j + 1} sources processed", flush=True)
    answer = dict(
        n=len(chosen),
        limits=dict(
            nodes=BUDGETS,
            max_candidates=MAX_CHECKS,
            floor=FLOOR,
            gap=GAP,
            previous_gap=PLAUSIBILITY,
        ),
        source=roots,
        policies=counts,
        discarded=discarded,
        paired={f"{a}_vs_{b}": v for (a, b), v in pairs.items()},
        engine=e.name,
        unique_reads=len(e.cache),
        nodes=e.total_nodes,
        seconds_engine=round(e.engine_seconds, 3),
        ordering=ordering,
        seconds_wall=round(time.perf_counter() - started, 3),
        screened_sources_mean_s=round(sum(root_times) / max(1, len(root_times)), 3),
    )
    return answer, examples


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("history")
    ap.add_argument("report")
    ap.add_argument("examples")
    ap.add_argument("--engine")
    ap.add_argument("--pilot", action="store_true")
    ap.add_argument("--n", type=int, default=120)
    args = ap.parse_args()
    with Engine(args.engine) as engine:
        report, examples = trial(load(args.history), engine, args.n, not args.pilot)
    Path(args.report).write_text(json.dumps(report, indent=2) + "\n")
    Path(args.examples).write_text(json.dumps(examples, indent=2) + "\n")
    print(json.dumps(report, indent=2))
