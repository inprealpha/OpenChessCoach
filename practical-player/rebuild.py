"""Run the original public CSV through one Stockfish thread and official Leela bindings."""

import argparse
import csv
import json
import math
import sys
from collections import Counter, defaultdict
from hashlib import sha256
import chess
import chess.engine
import pandas as pd
import check
import models
import stress
import reversal

DAY = 86400000
VAL = [0, 1, 3, 3, 5, 9, 99]


def cohort(csv_file):
    games = {}
    samples = defaultdict(dict)
    with open(csv_file, encoding="utf8") as f:
        for g in csv.DictReader(f):
            if g["rated"].lower() == "true" and len(g["moves"].split()) >= 20:
                games.setdefault(g["id"], g)
    for g in games.values():
        for s in ("white", "black"):
            if 1100 <= int(g[s + "_rating"]) < 1900:
                samples[g[s + "_id"]].setdefault(g["moves"], (g, s))
    repeat = {k for k, gs in samples.items() if len(gs) >= 20}
    seen = Counter(g["moves"] for k in repeat for g, s in samples[k].values())
    groups = []

    def order(gs):
        return (
            int(float(gs[0]["created_at"])),
            sha256(gs[0]["moves"].encode()).digest(),
        )

    for k in repeat:
        history = sorted(
            [(g, s) for g, s in samples[k].values() if seen[g["moves"]] == 1], key=order
        )
        if len(history) < 20:
            continue
        early = history[:10]
        boundary = max(int(float(g["last_move_at"])) for g, s in early) + DAY
        late = [
            (g, s) for g, s in history[-10:] if int(float(g["created_at"])) >= boundary
        ]
        if len(late) < 5:
            continue
        groups.append((early, late))
    groups.sort(
        key=lambda e: sha256(
            ("piece-test-17" + " ".join(g["moves"] + s for g, s in e[0])).encode()
        ).digest()
    )
    return groups


def attacks(early, late, allow_capture=False):
    seen = set()
    for gi, (g, side) in enumerate(early + late):
        tokens = g["moves"].split()
        b = chess.Board()
        for n, token in enumerate(tokens):
            m = b.parse_san(token)
            if b.turn == (side == "white") or n < 9 or n == len(tokens) - 1:
                b.push(m)
                continue
            capture = b.is_capture(m)
            if (capture and not allow_capture) or b.is_castling(m) or m.promotion:
                b.push(m)
                continue
            old = b.attacks_mask(m.from_square)
            b.push(m)
            targets = (
                (b.attacks_mask(m.to_square) & ~old)
                & b.occupied_co[b.turn]
                & ~(b.pawns | b.kings)
            )
            if b.is_check() or targets.bit_count() != 1:
                continue
            key = " ".join(b.fen().split()[:4])
            if key in seen:
                continue
            moves = list(b.legal_moves)
            sq = chess.msb(targets)
            nm = sum(1 for x in moves if x.from_square == sq)
            if nm in (0, len(moves)):
                continue
            seen.add(key)
            yield gi, n + 1, b, sq, m, g, side, capture, tokens[n + 1]


def original_policy(b, model, backends):
    state = backends.GameState(None, [m.uci() for m in b.move_stack])
    out = model.evaluate(state.as_input(model))[0]
    raw = out.p_raw(*state.policy_indices())
    high = max(raw)
    probs = [math.exp(z - high) for z in raw]
    denom = sum(probs)
    return {b.parse_uci(u): p / denom for u, p in zip(state.moves(), probs)}


def analyse(e, b, moves, nodes):
    out = e.analyse(b, chess.engine.Limit(nodes=nodes), game=object(), root_moves=moves)
    return (out["pv"][0], out["score"].relative.score(mate_score=10000), out["depth"])


def search(e, b, sq, token, nodes):
    legal = list(b.legal_moves)
    A = [m for m in legal if m.from_square == sq]
    B = [m for m in legal if m.from_square != sq]
    f, cf, df = analyse(e, b, A, nodes)
    o, co, do = analyse(e, b, B, nodes)
    first = b.copy()
    first.pop()
    prev = first.pop()
    pm, cp, dp = analyse(e, first, None, nodes)
    pactual = cp if pm == prev else analyse(e, first, [prev], nodes)[1]
    actual = b.parse_san(token)
    acf = (
        cf if actual == f else co if actual == o else analyse(e, b, [actual], nodes)[1]
    )
    return dict(
        f=f.uci(),
        o=o.uci(),
        cf=cf,
        co=co,
        df=df,
        do=do,
        cp=cp,
        pactual=pactual,
        own_target=int(prev.to_square == sq),
        moved=int(actual.from_square == sq),
        acf=acf,
        hit_f=int(actual == f),
        hit_o=int(actual == o),
    )


def context(b, sq, m, g, side, s, p):
    legal = list(p)
    f = chess.Move.from_uci(s["f"])
    o = chess.Move.from_uci(s["o"])
    rating = int(g[side + "_rating"])
    other = "black" if side == "white" else "white"
    base, inc = map(int, g["increment_code"].split("+"))
    gmv = [u for u in legal if u.from_square == sq]
    piece = b.piece_type_at(sq)
    attack = b.piece_type_at(m.to_square)
    target_cost = VAL[piece]
    attacker_cost = VAL[attack]
    material = sum(
        VAL[i]
        * (
            b.pieces_mask(i, b.turn).bit_count()
            - b.pieces_mask(i, not b.turn).bit_count()
        )
        for i in range(1, 6)
    )
    return dict(
        rating=rating,
        orr=int(g[other + "_rating"]),
        white=int(b.turn),
        base=base,
        inc=inc,
        material=material,
        total_pieces=b.occupied.bit_count(),
        attacker=attack,
        piece=piece,
        pinned=int(b.is_pinned(not b.turn, m.to_square)),
        defenders=len(b.attackers(b.turn, sq)),
        attackers=len(b.attackers(not b.turn, sq)),
        cheap=int(attacker_cost < target_cost),
        choices=len(legal),
        nA=len(gmv),
        n_check=sum(b.gives_check(u) for u in legal),
        n_cap=sum(b.is_capture(u) for u in legal),
        maia_A=sum(p[u] for u in gmv),
        p_f=p[f],
        p_o=p[o],
        a_max=max(p[u] for u in gmv),
        b_max=max(p[u] for u in legal if u.from_square != sq),
        entropy=-sum(q * math.log(q) for q in p.values() if q),
        f_check=int(b.gives_check(f)),
        o_check=int(b.gives_check(o)),
        f_capture=int(b.is_capture(f)),
        o_capture=int(b.is_capture(o)),
    )


def selected(i, gi, n):
    return (
        int.from_bytes(sha256(f"press-v1/{i}/{gi}/{n}".encode()).digest()[:4], "big")
        % 10
        == 0
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", required=True)
    parser.add_argument("--stockfish", required=True)
    for i in [1100, 1500, 1900]:
        parser.add_argument(f"--maia{i}", required=True)
    args = parser.parse_args()
    try:
        from lczero import backends
    except ImportError:
        import backends
    nets = {
        i: backends.Backend(backends.Weights(getattr(args, f"maia{i}")), "eigen")
        for i in (1100, 1500, 1900)
    }
    groups = cohort(args.csv)
    records = []
    deeper = []
    with chess.engine.SimpleEngine.popen_uci(args.stockfish) as e:
        e.configure({"Threads": 1, "Hash": 1})
        for i, group in enumerate(groups):
            for gi, n, b, sq, m, g, side, capture, tok in attacks(*group):
                rating = int(g[side + "_rating"])
                band = 1100 if rating < 1300 else 1500 if rating < 1700 else 1900
                p = original_policy(b, nets[band], backends)
                for nodes, storage in [(3000, records), (18000, deeper)]:
                    if nodes == 18000 and not selected(i, gi, n):
                        continue
                    row = dict(player=i, game=gi, ply=n, eco=g["opening_eco"])
                    results = search(e, b, sq, tok, nodes)
                    row.update(results)
                    row.update(context(b, sq, m, g, side, results, p))
                    storage.append(row)
            if (i + 1) % 10 == 0:
                print(f"Processed {i+1} histories", file=sys.stderr)
    d = models.targets(pd.DataFrame(records))
    high = models.targets(pd.DataFrame(deeper))
    pred = models.fit(d)
    blocks, gap = models.records(d, pred)
    result = models.aggregate(d)
    result["sham_gap_median"] = gap
    result["deep"] = models.compare_deep(d, high)
    with chess.engine.SimpleEngine.popen_uci(args.stockfish) as e:
        e.configure({"Threads": 1, "Hash": 1})
        checked = reversal.deeper_recheck(groups, d, high, e, attacks, search)
        result["reversal"] = reversal.validate(d, checked)

    result["tests"] = check.evaluate(blocks)
    result["sensitivity"] = stress.run(pd.DataFrame(records), pd.DataFrame(deeper))
    print(json.dumps(check.normalize(result), indent=2))


if __name__ == "__main__":
    main()
