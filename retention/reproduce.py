"""Stress tests for repeated chess decisions. All player and position data stay in memory."""

import argparse
from collections import defaultdict, Counter
import csv
import json
from hashlib import sha256
from random import Random
from statistics import mean
import chess
import chess.engine

VALUE = {1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 100, None: 0}
VALUES = VALUE


# Select histories and candidate boards using the same public source for each audit.
def eligible_games(source):
    rows = {}
    with open(source, encoding="utf8") as f:
        for g in csv.DictReader(f):
            if g["rated"].lower() != "true" or len(g["moves"].split()) < 20:
                continue
            rows.setdefault(g["id"], g)
    histories = defaultdict(dict)
    for g in sorted(
        rows.values(),
        key=lambda g: (float(g["created_at"]), sha256(g["moves"].encode()).digest()),
    ):
        for side in ["white", "black"]:
            if 1100 <= int(g[side + "_rating"]) < 1900:
                histories[g[side + "_id"]].setdefault(g["moves"], (g, side))
    players = [
        list(games.values())[:20] for games in histories.values() if len(games) >= 20
    ]
    players.sort(
        key=lambda games: sha256(
            ("recap1" + "".join(g["moves"] + s for g, s in games)).encode()
        ).digest()
    )
    return players


def boards(games, player):
    seen = set()
    for n, (g, side) in enumerate(games):
        board = chess.Board()
        opp_capture = False
        for ply, token in enumerate(g["moves"].split()):
            actual = board.parse_san(token)
            if (
                opp_capture
                and board.turn == (side == "white")
                and ply >= 10
                and not board.is_check()
            ):
                sq = board.peek().to_square
                takes = sorted(
                    m.uci()
                    for m in board.generate_legal_moves(to_mask=chess.BB_SQUARES[sq])
                    if m.promotion is None
                )
                key = " ".join(board.fen().split()[:4])
                if takes and key not in seen:
                    seen.add(key)
                    yield dict(
                        player=player,
                        game=n,
                        ply=ply,
                        eco=g["opening_eco"],
                        target=chess.square_name(sq),
                        fen=board.fen(),
                        takes=takes,
                        played=actual.uci(),
                        day=int(float(g["created_at"])) // 86400000,
                        rating=int(g[side + "_rating"]),
                    )
            opp_capture = (
                board.is_capture(actual)
                and not board.is_en_passant(actual)
                and actual.promotion is None
            )
            board.push(actual)


def positions(games, player):
    seen = set()
    for n, (g, side) in enumerate(games):
        b = chess.Board()
        moves = g["moves"].split()
        for ply, t in enumerate(moves[:-1]):
            m = b.parse_san(t)
            test = (
                b.turn == (side == "white")
                and ply >= 10
                and b.is_capture(m)
                and not b.is_en_passant(m)
                and m.promotion is None
            )
            b.push(m)
            if not test or b.is_check():
                continue
            taken = m.to_square
            if not any(b.generate_legal_moves(to_mask=chess.BB_SQUARES[taken])):
                continue
            cnt = 0
            for r in b.generate_legal_moves():
                if b.is_capture(r) or b.gives_check(r):
                    cnt += 1
                    if cnt >= 2:
                        break
            if cnt < 2:
                continue
            key = " ".join(b.fen().split()[:4])
            if key in seen:
                continue
            seen.add(key)
            actual = b.parse_san(moves[ply + 1])
            yield dict(
                player=player,
                game=n,
                ply=ply,
                eco=g["opening_eco"],
                target=chess.square_name(taken),
                fen=b.fen(),
                played=actual.uci(),
                day=int(float(g["created_at"])) // 86400000,
                rating=int(g[side + "_rating"]),
                takes=[],
            )


def candidate(board):
    if board.is_check():
        return None
    for m in sorted(board.generate_legal_captures(), key=lambda m: m.uci()):
        if board.is_en_passant(m) or m.promotion:
            continue
        if (
            VALUES[board.piece_type_at(m.from_square)]
            > VALUES[board.piece_type_at(m.to_square)]
        ):
            continue
        board.push(m)
        ok = False
        if not board.is_check() and any(
            board.generate_legal_moves(to_mask=chess.BB_SQUARES[m.to_square])
        ):
            cnt = 0
            for r in board.generate_legal_moves():
                if board.is_capture(r) or board.gives_check(r):
                    cnt += 1
                    if cnt >= 2:
                        ok = True
                        break
        board.pop()
        if ok:
            return m.uci()
    return None


def observe(games, player):
    seen = set()
    for n, (g, side) in enumerate(games):
        b = chess.Board()
        for ply, t in enumerate(g["moves"].split()):
            if ply >= 10 and b.turn == (side == "white"):
                move = candidate(b)
                key = " ".join(b.fen().split()[:4])
                if move:
                    if key not in seen:
                        seen.add(key)
                        actual = b.parse_san(t)
                        yield dict(
                            player=player,
                            game=n,
                            ply=ply,
                            eco=g["opening_eco"],
                            target=move[2:4],
                            fen=b.fen(),
                            played=actual.uci(),
                            capture=b.is_capture(actual),
                            day=int(float(g["created_at"])) // 86400000,
                            rating=int(g[side + "_rating"]),
                            takes=[],
                            candidate=move,
                        )
                    break
            b.push_san(t)


# Search completed, unbounded iterations only. Every root has a fresh hash.
def analyze(engine, board, n, count):
    res = engine.analyse(
        board,
        chess.engine.Limit(depth=n),
        multipv=count,
        game=object(),
        info=chess.engine.INFO_ALL,
    )
    order = []
    for row in res:
        if "pv" not in row or not row["pv"]:
            return []
        line = [m.uci() for m in row["pv"][:5]]
        if row.get("upperbound") or row.get("lowerbound") or row["depth"] != n:
            return []
        order.append(
            (
                line[0],
                row["score"].pov(board.turn).score(mate_score=30000),
                row["depth"],
                line,
            )
        )
    if (
        len(order) != min(count, board.legal_moves.count())
        or len({x[0] for x in order}) != len(order)
        or any(x[1] < y[1] for x, y in zip(order, order[1:]))
    ):
        return []
    return order


def analyze_one(engine, record, n, child):
    board = chess.Board(record["fen"])
    root = analyze(engine, board, n, 3)
    results = dict(root=root)
    sc = {m: v for m, v, _, _ in root}
    need = set(record["takes"]) | {record["played"]}
    for move in sorted(need):
        if not child or (move in sc and child > 0):
            continue
        board.push_uci(move)
        tmp = analyze(engine, board, abs(child), 1)
        if tmp:
            _, cp, depth, line = tmp[0]
            results[move] = (-cp, depth, line)
        elif board.is_game_over():
            results[move] = (29999 if board.is_checkmate() else 0, 0, [])
        board.pop()
    return results


# Audit 1. Compare two ways of taking back.
def grade(rec, ev):
    root = ev["root"]
    if not root:
        return None
    sc = {m: v for m, v, *_ in root}
    top = max(sc.values())
    if abs(top) > 400:
        return None
    moves = rec["takes"]
    score = [sc[m] if m in sc else ev[m][0] if m in ev else None for m in moves]
    if None in score:
        return None
    high = score.index(max(score))
    good = moves[high]
    bad = moves[1 - high]
    if good not in sc or top - max(score) > 40 or max(score) - min(score) < 120:
        return None
    played = rec["played"]
    kind = "strong" if played == good else "weak" if played == bad else "other"
    return dict(
        good=good,
        bad=bad,
        kind=kind,
        both=bad in sc,
        visible=bad in sc or played == bad,
        best=top,
        delta=max(score) - min(score),
        unique=all(m == good or v <= max(score) - 120 for m, v in sc.items()),
        reply=ev[bad][2][0]
        if bad not in sc and ev[bad][2]
        else next(
            (line[1] for m, _, _, line in root if m == bad and len(line) > 1), None
        ),
    )


def decisions(x):
    board = chess.Board(x["fen"])
    target = chess.parse_square(x["target"])

    def piece(m):
        return board.piece_type_at(m.from_square)

    values = {1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 99}
    test = [chess.Move.from_uci(x[key]) for key in ["good", "bad"]]

    def rank(fn):
        a, b = [fn(m) for m in test]
        return 1 if a > b else 0 if b > a else 0.5

    def safe(m):
        board.push(m)
        safe = not any(board.generate_legal_moves(to_mask=chess.BB_SQUARES[target]))
        board.pop()
        return safe

    return {
        "cheap": rank(lambda m: -values[piece(m)]),
        "pawn": rank(lambda m: piece(m) == 1),
        "center": rank(lambda m: abs(chess.square_file(m.from_square) - 3.5)),
        "check": rank(board.gives_check),
        "king": rank(
            lambda m: -chess.square_distance(board.king(board.turn), m.from_square)
        ),
        "short": rank(lambda m: -chess.square_distance(m.from_square, target)),
        "safe": rank(safe),
        "played": 1 if x["kind"] == "strong" else 0 if x["kind"] == "weak" else 0.5,
        "switch": 0 if x["kind"] == "strong" else 1 if x["kind"] == "weak" else 0.5,
        "lex": int(x["good"] < x["bad"]),
    }


def attach(x):
    board = chess.Board(x["fen"])

    def typ(m):
        return board.piece_at(chess.parse_square(x[m][:2])).symbol().upper()

    x["pieces"] = tuple(sorted([typ("good"), typ("bad")]))
    x["piece"] = typ("good")
    x["heur"] = decisions(x)
    return x


# Audit 2. Play the other side. The static exchange shortcut alternates lowest-value recaptures.
def qualify(records, q):
    idx = q["i"]
    r = records[idx]
    top = sorted(q["root"], key=lambda a: -a[1])
    if len(top) < 2 or not -400 <= top[0][1] <= 800 or top[0][1] - top[1][1] < 120:
        return None
    return {
        **r,
        "i": idx,
        "answer": top[0][0],
        "score": top[0][1],
        "gap": top[0][1] - top[1][1],
        "miss": top[0][0] != r["played"],
        "depth": top[0][2],
    }


def takevalue(b, m):
    return 1 if b.is_en_passant(m) else VALUE[b.piece_type_at(m.to_square)]


def exchange(b, target):
    if not b.piece_type_at(target):
        return 0
    takes = list(b.generate_legal_moves(to_mask=chess.BB_SQUARES[target]))
    if not takes:
        return 0
    m = min(takes, key=lambda m: VALUE[b.piece_type_at(m.from_square)])
    v = takevalue(b, m)
    b.push(m)
    v -= exchange(b, target)
    b.pop()
    return max(v, 0)


def evaluate(x):
    b = chess.Board(x["fen"])
    target = chess.parse_square(x["target"])
    a = chess.Move.from_uci(x["answer"])
    x["class"] = (
        "takeback"
        if target == a.to_square
        else "check"
        if b.gives_check(a)
        else "other capture"
        if b.is_capture(a)
        else "quiet"
    )
    x["opp_recap"] = x["played"][2:4] == x["target"]
    x["piece"] = b.piece_type_at(a.from_square)
    policy = {}
    for m in b.generate_legal_moves():
        check = int(b.gives_check(m))
        rec = int(m.to_square == target)
        victim = takevalue(b, m)
        price = VALUE[b.piece_type_at(m.from_square)]
        b.push(m)
        see = victim - exchange(b, m.to_square)
        b.pop()
        policy[m.uci()] = {
            "cheap": (rec, -price),
            "big": (victim, -price),
            "check": (check, victim, -price),
            "see": (see, check, rec, victim, -price),
            "random": 0,
        }

    def score(key, hide=False):
        options = [
            z[key] for mv, z in policy.items() if not (hide and mv == x["played"])
        ]
        best = max(options)
        return int(policy[x["answer"]][key] == best) / options.count(best)

    x["p"] = {k: score(k) for k in next(iter(policy.values()))}
    if x["miss"]:
        x["p"].update({k + "-exclude": score(k, True) for k in list(x["p"])})
    return x


# Audit 3. Pick an opportunity independently of the move the player actually made.
def score(entry, result):
    sc = {m: v for m, v, *rest in result["root"]}
    if not sc:
        return None
    best = max(sc.values())
    if abs(best) > 400:
        return None
    own = entry["played"]
    actual = sc.get(own)
    if actual is None:
        if own not in result:
            return None
        actual = result[own][0]
    return best - actual


def group(rows):
    d = defaultdict(list)
    for x in rows:
        d[x["player"]].append(x)
    return d


def fr(bools):
    xs = list(bools)
    return (sum(xs), len(xs), round(100 * sum(xs) / len(xs), 2) if xs else None)


def contrast(games, condition):
    pairs = []
    for rows in games.values():
        before = [x for x in rows if x["game"] < 10]
        after = [x for x in rows if x["game"] >= 10]
        if before and after and condition(before):
            pairs.append(
                (mean(x["fail"] for x in before), mean(x["fail"] for x in after))
            )
    if not pairs:
        return None
    diffs = [100 * (a - b) for a, b in pairs]
    avg = mean(diffs)
    rates = [round(100 * mean(col), 2) for col in zip(*pairs)]
    return dict(
        n=len(pairs),
        before_pct=rates[0],
        after_pct=rates[1],
        drop_pp=round(avg, 2),
        improved=sum(v > 0 for v in diffs),
        tied=sum(v == 0 for v in diffs),
    )


def recovery(games):
    outputs = []
    for rows in games.values():
        first = next((x for x in rows if x["fail"]), None)
        if not first:
            continue
        nxt = next(
            (
                t
                for t in rows
                if t["game"] > first["game"]
                and first["eco"] != t["eco"]
                and first["target"] != t["target"]
                and t["day"] >= first["day"] + 2
            ),
            None,
        )
        if nxt:
            outputs.append(not nxt["fail"])
    return fr(outputs)


def shuffled(games, count=1000):
    rng = Random(116)
    outcomes = []
    for iteration in range(count):
        r = []
        for rows in games.values():
            fails = [x["fail"] for x in rows]
            rng.shuffle(fails)
            i = next((i for i, v in enumerate(fails) if v), None)
            if i is None:
                continue
            first = rows[i]
            nxt = next(
                (
                    j
                    for j, t in enumerate(rows)
                    if t["game"] > first["game"]
                    and first["eco"] != t["eco"]
                    and first["target"] != t["target"]
                    and t["day"] >= first["day"] + 2
                ),
                None,
            )
            if nxt is not None:
                r.append(not fails[nxt])
        if r:
            outcomes.append(mean(r))
    if not outcomes:
        return None
    outcomes.sort()
    return (
        round(100 * mean(outcomes), 2),
        round(100 * outcomes[int(0.025 * len(outcomes))], 2),
        round(100 * outcomes[int(0.975 * len(outcomes))], 2),
    )


# The same reporting logic handles an in-memory run and independent local validation.
def rate(rows, key):
    return round(100 * mean(key(x) for x in rows), 2) if rows else None


def pairs_a(rows):
    counts = Counter()
    first = []
    for g in group(rows).values():
        p = [
            (s, t)
            for s in g
            for t in g
            if s["kind"] == "weak"
            and s["game"] != t["game"]
            and s["target"] != t["target"]
        ]
        counts["source_error"] += any(x["kind"] == "weak" for x in g)
        counts["other_game_and_square"] += bool(p)
        counts["other_eco_too"] += any(s["eco"] != t["eco"] for s, t in p)
        counts["same_piece_classes_opposite_answer"] += any(
            s["piece"] != t["piece"] and s["pieces"] == t["pieces"] for s, t in p
        )
        later = [
            t
            for s, t in p
            if s["eco"] != t["eco"]
            and s["game"] < t["game"]
            and t["day"] >= s["day"] + 2
        ]
        if later:
            first.append(later[0])
    return dict(players=counts, first_later=Counter(x["kind"] for x in first))


def summarize_a(rows):
    return dict(
        n=len(rows),
        players=len(group(rows)),
        history=Counter(x["kind"] for x in rows),
        cheap_ties_half_pct=rate(rows, lambda x: x["heur"]["cheap"]),
        by_history_size={
            n: pairs_a([r for r in rows if r["game"] < n]) for n in [5, 10, 20]
        },
    )


def recapture(records, query):
    total = screen = 0
    all_items = []
    available = []
    for i, item in enumerate(records):
        if len(item["takes"]) != 2:
            continue
        total += 1
        a = grade(item, query(i, item, 7, 7))
        if not a:
            continue
        screen += 1
        b = grade(item, query(i, item, 10, 10))
        if not b or a["good"] != b["good"]:
            continue
        x = attach({**item, **b})
        all_items.append(x)
        if a["visible"] and b["visible"]:
            available.append(x)
    return dict(
        two_legal_choices=total,
        first_pass=screen,
        stored_only=summarize_a(available),
        with_extra_searches=summarize_a(all_items),
    )


def pairs_b(rows):
    counts = Counter()
    first = []
    for g in group(rows).values():
        p = [
            (s, t)
            for s in g
            for t in g
            if s["game"] != t["game"]
            and s["target"] != t["target"]
            and s["answer"][2:4] != t["answer"][2:4]
            and s["eco"] != t["eco"]
            and t["miss"]
        ]
        if not p:
            continue
        counts["any_source"] += 1
        counts["any_source_matching_reply_class"] += any(
            s["class"] == t["class"] for s, t in p
        )
        counts["both_missed"] += any(s["miss"] for s, t in p)
        counts["both_missed_matching_reply_class"] += any(
            s["miss"] and s["class"] == t["class"] for s, t in p
        )
        counts["both_missed_one_takeback_one_other"] += any(
            s["miss"] and ((s["class"] == "takeback") != (t["class"] == "takeback"))
            for s, t in p
        )
        counts["source_then_either_kind_available"] += any(
            {t["class"] == "takeback" for a, t in p if a is s} == {True, False}
            for s in g
        )
        future = [t for s, t in p if t["day"] >= s["day"] + 2 and t["game"] > s["game"]]
        if future:
            first.append(future[0])
    return dict(players=counts, first_later=Counter(x["class"] for x in first))


def summarize_b(rows):
    return dict(
        n=len(rows),
        players=len(group(rows)),
        kinds=Counter(x["class"] for x in rows),
        replay_pct=rate(rows, lambda x: not x["miss"]),
        heuristic_pct={
            k: rate(rows, lambda x: x["p"][k])
            for k in sorted(set.intersection(*(set(x["p"]) for x in rows)))
        }
        if rows
        else {},
    )


def replies(records, query):
    rows = []
    screen = 0
    for i, item in enumerate(records):
        a = qualify(records, {"i": i, **query(i, item, 7, 0)})
        if not a:
            continue
        screen += 1
        b = qualify(records, {"i": i, **query(i, item, 10, 0)})
        if b and a["answer"] == b["answer"]:
            rows.append(evaluate(b))
    fresh = [r for r in rows if r["miss"]]
    # Stress-test only the unplayed targets at a third depth. This is not a new search
    # over the full dataset and cannot estimate false negatives.
    retained = []
    same = 0
    for r in fresh:
        i = r["i"]
        probe = query(i, records[i], 13, 0)
        same += bool(probe["root"] and probe["root"][0][0] == r["answer"])
        audit = qualify(records, {"i": i, **probe})
        if audit and audit["answer"] == r["answer"]:
            retained.append(r)
    return dict(
        depth13_unplayed_same_move=same,
        depth13_unplayed_still_qualifies=summarize_b(retained),
        candidates=len(records),
        first_pass=screen,
        all_replies=summarize_b(rows),
        unplayed_replies=summarize_b(fresh),
        by_history_size={
            n: pairs_b([r for r in rows if r["game"] < n]) for n in [5, 10, 20]
        },
    )


def behavior(rows):
    g = group(rows)
    return dict(
        n=len(rows),
        players=len(g),
        severe=fr(x["fail"] for x in rows),
        capture=fr(x["capture"] for x in rows),
        severe_if_capture=fr(x["fail"] for x in rows if x["capture"]),
        severe_if_declined=fr(x["fail"] for x in rows if not x["capture"]),
        fixed_split=contrast(g, lambda before: True),
        selected_by_one_early_miss=contrast(
            g, lambda before: any(x["fail"] for x in before)
        ),
        selected_by_two_early_misses=contrast(
            g, lambda before: sum(x["fail"] for x in before) >= 2
        ),
        first_later_after_miss=recovery(g),
        shuffled_pct_mean_lo_hi=shuffled(g),
    )


def passive(records, query):
    rows = []
    for i, item in enumerate(records):
        lo = query(i, item, 7, 7)
        hi = query(i, item, 10, 10)
        a, b = score(item, lo), score(item, hi)
        if a is None or b is None:
            continue
        rows.append({**item, "fail": b >= 120, "unstable": (a >= 120) != (b >= 120)})
    stable = [r for r in rows if not r["unstable"]]
    return dict(
        candidate_games=len(records),
        higher_depth=behavior(rows),
        agreement_only=behavior(stable),
    )


def run(games, engine):
    players = eligible_games(games)

    def ask(i, row, d, c):
        return analyze_one(engine, row, d, c)

    out = {}
    for typ, subset, select, report in [
        ("two_recaptures", players, boards, recapture),
        ("opponent_reply", players[:100], positions, replies),
        ("in_game_decisions", players[:100], observe, passive),
    ]:
        records = [item for idx, g in enumerate(subset) for item in select(g, idx)]
        out[typ] = dict(player_count=len(subset), **report(records, ask))
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("games", help="Local CSV from the public Lichess games dataset")
    p.add_argument("stockfish", help="Path to a Stockfish 17.1 UCI binary")
    args = p.parse_args()
    with chess.engine.SimpleEngine.popen_uci(args.stockfish) as engine:
        engine.configure(dict(Threads=1, Hash=16))
        print(json.dumps(run(args.games, engine), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
