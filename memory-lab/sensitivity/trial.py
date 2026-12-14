"""Private profile computation, paired forecasts and label-blind exercise selection."""
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import argparse
import hashlib
import json
import math
import multiprocessing as mp
import os
from pathlib import Path
import time
import chess
import chess.engine
from maia_adapter import Maia, parity, sha
from sample import save, load, prior, boardkey, TURNS, bucket

MODELS = ("pool", "maia", "pool_oe", "counts", "pool_exposure", "maia_oe", "damped", "placebo", "last")
WINDOWS = (1,3,6,12)
MODELS += ("early_oe","mix25","mix50") + tuple("recent"+str(n) for n in WINDOWS)
RANK = ("maia", "counts", "pool_exposure", "maia_oe", "damped", "early_oe")
POLICIES = RANK + ("uniform",)
SF = None


def normalize(values):
    total = math.fsum(values.values())
    assert total > 0
    return {m: v/total for m, v in values.items()}


def ratio(base, stats, kind="maia", damped=False):
    result = {}
    for m, p in base.items():
        r = (stats["actual"].get(m, 0) + 1)/(stats[kind].get(m, 0) + 1)
        if damped:
            r = min(2., max(.5, math.sqrt(r)))
        result[m] = p*r
    return normalize(result)


def mixed(base, first, second, fraction):
    scale = sum(first["actual"].values()) / sum(second["actual"].values())
    combo = {kind: {move:(1-fraction)*first[kind].get(move,0) + fraction*scale*second[kind].get(move,0)
                    for move in base} for kind in ("actual","maia")}
    return ratio(base, combo)


def predictions(case, own, other):
    maia, pool = case["maia"], case["pool"]
    turn = str(case["turn"])
    counts = own[turn]
    prior_move = case["previous"]
    result = {
        "maia": maia, "pool": pool, "pool_oe": ratio(pool, counts, "pool"),
        "counts": normalize({m: 4*p + counts["actual"].get(m, 0) for m,p in maia.items()}),
        "pool_exposure": ratio(maia, counts, "pool"),
        "maia_oe": ratio(maia, counts), "damped": ratio(maia, counts, damped=True),
        "placebo": ratio(maia, other[turn]),
        "last": ({m: .65 * (m == prior_move) + .35 * p for m,p in maia.items()}
                 if prior_move is not None else maia)
    }
    result["early_oe"] = result["maia_oe"] if case["turn"] <= 8 else maia
    result["mix25"] = mixed(maia, counts, other[turn], .25)
    result["mix50"] = mixed(maia, counts, other[turn], .50)
    for n in WINDOWS:
        result["recent"+str(n)] = ratio(maia, own[f"{turn}/{n}"])
    assert all(p.keys() == maia.keys() and abs(sum(p.values())-1) < 1e-6 for p in result.values())
    return result


def features(profile, pool, runtime):
    side = profile["side"]
    seen, history, starts = set(), {}, set()
    records, boards, retained = [], [], []
    count = {str(t): {"actual": Counter(), "pool": Counter(), "maia": Counter()} for t in TURNS}
    for turn in TURNS:
        for n in WINDOWS:
            count[f"{turn}/{n}"] = {"actual": Counter(), "maia": Counter()}
    mean_rating = sum(g[0] for g in profile["train"]) / len(profile["train"])
    speed = int(sum(g[2] for g in profile["train"]) > len(profile["train"])/2)
    for phase in ("train", "test", "late"):
        if phase == "test":
            may_seen = seen.copy()
        if phase == "late":
            seen = may_seen.copy()
        for g, (rating, opponent, pace, text) in enumerate(profile[phase]):
            b = chess.Board()
            moves = []
            for ply, san in enumerate(text.split()):
                actual = b.parse_san(san)
                if ply % 2 == side:
                    key = boardkey(b)
                    turn = ply//2 + 1
                    if turn in TURNS:
                        boards.append((b.copy(), rating, opponent))
                        records.append({"test": phase != "train", "game": g, "turn": turn,
                                        "late": phase=="late", "marked": profile[phase+"_marked"][g],
                                        "shift": abs(rating-mean_rating), "new_speed": pace != speed,
                                        "rating": rating, "pace": pace, "key": key,
                                        "actual": actual.uci(), "prefix": list(moves),
                                        "new": key not in seen, "prior_start": tuple(moves[:4]) in starts,
                                        "previous": history.get(key)})
                    if phase == "train":
                        history[key] = actual.uci()
                    seen.add(key)
                moves.append(actual.uci())
                b.push(actual)
            if phase == "train":
                starts.add(tuple(moves[:4]))
    for start in range(0, len(boards), 48):
        batch = runtime.distribution(boards[start:start+48])
        for case, maia in zip(records[start:start+48], batch):
            turn = case["turn"]
            pooled = prior(pool, case.pop("key"), turn, side, case["rating"], case["pace"], maia)
            assert case["actual"] in maia and (case["previous"] is None or case["previous"] in maia)
            if case.pop("test"):
                case["maia"] = maia
                case["pool"] = pooled
                retained.append(case)
            else:
                stats = count[str(turn)]
                stats["actual"][case["actual"]] += 1
                stats["maia"].update(maia)
                stats["pool"].update(pooled)
                for n in WINDOWS:
                    if len(profile["train"]) - case["game"] <= n:
                        partial = count[f"{turn}/{n}"]
                        partial["actual"][case["actual"]] += 1
                        partial["maia"].update(maia)
    return {"count": count, "tests": retained, "n": len(records), "training": len(profile["train"])}


def ordered(p):
    return sorted(p, key=lambda m: (-p[m], m))


def forecast(own, other):
    rows = []
    for case in own["tests"]:
        if len(case["maia"]) < 2:
            continue
        actual = case["actual"]
        group = "novel" if case["new"] else "repeat"
        groups = ["all", group, group + "_turn" + str(case["turn"])]
        groups += [group + "_rating" + str(bucket(case["rating"])), group + "_speed" + str(case["pace"])]
        if case["new"] and not case["prior_start"]:
            groups.append("novel_start")
        if case["previous"] is not None:
            groups.append("training_repeat")
        if case["new"]:
            groups.append("novel_history_under20" if own["training"] < 20 else "novel_history_20plus")
        if case["new"]:
            groups.append("novel_marked" if case["marked"] else "novel_plain")
            groups.append("novel_speed_shift" if case["new_speed"] else "novel_speed_same")
            drift = case["shift"]
            groups.append("novel_shift_" + ("lt50" if drift<50 else "50to99" if drift<100 else "ge100"))
        if case["late"]:
            groups = ["late_"+g for g in groups]
        methods = {}
        for name, p in predictions(case, own["count"], other["count"]).items():
            best = ordered(p)[0]
            brier = 1 - 2*p[actual] + sum(v*v for v in p.values())
            methods[name] = [int(best == actual), -math.log2(max(1e-15, p[actual])), brier, p[best]]
        rows.append([groups, methods])
    return {"rows": rows, "calls": own["n"], "heldout": len(own["tests"])}


def start_engine():
    sf = chess.engine.SimpleEngine.popen_uci(os.environ["OCC_ENGINE"], timeout=120)
    sf.configure({"Threads": 1, "Hash": 1})
    assert sf.id["name"] == "Stockfish 17.1"
    return sf


def win(score):
    if score.is_mate():
        return float(score.score(mate_score=100000) > 0)
    cp = min(1000, max(-1000, score.score()))
    return 1 / (1 + math.exp(-.00368208*cp))


def search(board, nodes, forced=None):
    row = SF.analyse(board, chess.engine.Limit(nodes=nodes),
                     root_moves=[forced] if forced else None, game=object())
    return win(row["score"].pov(board.turn)), row["pv"][0]


def loss(board, best, value, move, nodes):
    if move == best:
        return 0.
    after = board.copy()
    after.push(move)
    end = after.outcome(claim_draw=False)
    if end:
        p = .5 if end.winner is None else float(end.winner == board.turn)
    else:
        p, ev = search(board, nodes, move)
        assert ev == move
    return max(0., value - p)


def replay(prefix):
    b = chess.Board()
    for move in prefix:
        b.push_uci(move)
    return b


def choose(i, available):
    # Each option contains only predecision information. No recorded reply enters this function.
    entries, mass = [], Counter()
    n, options = 0, 0
    for key, prefix, probabilities in available:
        b = replay(prefix)
        candidates = sorted({m for p in probabilities.values() for m in ordered(p)[:2]})
        assert len(candidates) <= 10
        before, best = search(b, 8000)
        losses = {m: loss(b, best, before, b.parse_uci(m), 4000) for m in candidates}
        n += 1
        options += len(candidates)
        for k, p in probabilities.items():
            mass[k] += sum(p[m] for m in candidates)
        if max(losses.values()) < .05:
            continue
        scores = {k: sum(p[m]*v for m,v in losses.items() if v >= .05)
                  for k,p in probabilities.items()}
        entries.append((key, scores))
    games = {key[0] for key, _ in entries}
    counts = {"roots": n, "candidate_count": options, "positive_roots": len(entries),
              "positive_games": len(games), "mass": mass}
    if len(games) < 3:
        return counts, None
    picks = {}
    for method in RANK:
        taken, seen = [], set()
        for (g, t), rates in sorted(entries, key=lambda x: (-x[1][method], x[0])):
            if g not in seen:
                taken.append((g, t))
                seen.add(g)
                if len(taken) == 3:
                    break
        assert len(taken) == 3
        picks[method] = taken

    def randomize(label):
        return hashlib.sha256(f"memory-list-v1|{i}|{label}".encode()).digest()

    chosen_games = sorted(games, key=lambda g: randomize(f"game/{g}"))[:3]
    picks["uniform"] = [min((k for k, _ in entries if k[0] == g), key=randomize) for g in chosen_games]
    return counts, picks


def exercises(i, own, other):
    prepared, lookup = [], {}
    for case in own["tests"]:
        if case["late"] or not case["new"] or len(case["maia"]) < 2:
            continue
        key = case["game"], case["turn"]
        lookup[key] = case
        all_probs = predictions(case, own["count"], other["count"])
        prepared.append((key, case["prefix"], {k: all_probs[k] for k in RANK}))
    stats, picks = choose(i, prepared)
    if picks is None:
        return {"stats": stats}
    losses = {}
    for key in sorted(set(k for keys in picks.values() for k in keys)):
        record = lookup[key]
        b = replay(record["prefix"])
        before, best = search(b, 40000)
        losses[key] = loss(b, best, before, b.parse_uci(record["actual"]), 40000)
    stats["judged"] = len(losses)
    output = {}
    for name, rows in picks.items():
        values = [losses[k] for k in rows]
        output[name] = {"mean_loss": sum(values)/3, "error_05": sum(v >= .05 for v in values)/3,
                        "error_10": sum(v >= .10 for v in values)/3,
                        "top_changed": int(rows[0] != picks["maia"][0]),
                        "set_changed": int(set(rows) != set(picks["maia"])),
                        "slots_replaced": 3-len(set(rows)&set(picks["maia"])),
                        "games_changed": 3-len({g for g,t in rows}&{g for g,t in picks["maia"]}),
                        **{f"top{a}_to{b}": int(picks["maia"][0][1]==a and rows[0][1]==b)
                           for a in TURNS for b in TURNS},
                        **{f"turn{t}": sum(tt == t for g,tt in rows) for t in TURNS}}
    return {"stats": stats, "lists": output}


def initialize(config):
    global STATE, STAGE, DEST, STAMP, INPUT, POOL, MODEL, SF
    STATE, STAGE, STAMP = config
    DEST = STATE / STAGE
    INPUT = load(STATE/"inputs.json.gz")
    if STAGE == "features":
        POOL = load(STATE / "pool.json.gz")
        MODEL = Maia()


def calculate(i):
    path = DEST/f"{i}.json.gz"
    if path.is_file():
        assert load(path)["stamp"] == STAMP
        return i
    if STAGE == "features":
        result = features(INPUT["profiles"][i], POOL, MODEL)
    else:
        own = load(STATE/"features"/f"{i}.json.gz")
        other = load(STATE/"features"/f"{INPUT['placebo'][i]}.json.gz")
        assert own["stamp"] == other["stamp"] == STAMP
        result = forecast(own, other) if STAGE == "forecast" else exercises(i, own, other)
    result["stamp"] = STAMP
    save(path, result)
    return i


def calculate_batch(batch):
    global SF
    if STAGE == "exercises":
        SF = start_engine()
    try:
        return [calculate(i) for i in batch]
    finally:
        if SF is not None:
            SF.quit()
            SF = None


def run(out, workers, stages):
    state = out / "private"
    data = load(out/"sample.json")
    assert data.get("sensitivity") == "posthoc-suffix-v1", "Use a fresh sensitivity directory"
    assert sha(state/"inputs.json.gz") == data["input_sha256"]
    assert sha(state/"pool.json.gz") == data["pool_sha256"]
    info = parity()
    print("parity", info, flush=True)
    save(out / "parity.json", info)
    fingerprint = hashlib.sha256()
    for f in ("sample.py", "trial.py", "maia_adapter.py", "deployed.mjs", "PROTOCOL.md"):
        fingerprint.update(Path(__file__).with_name(f).read_bytes())
    fingerprint.update((out/"sample.json").read_bytes())
    for key in ("model_sha256", "engine_sha256", "commit", "onnxruntime", "numpy", "chess"):
        fingerprint.update(str(info[key]).encode())
    stamp = fingerprint.hexdigest()
    n = data["accounts"]
    timings = load(out/"timing.json") if (out/"timing.json").is_file() else {}
    for stage in stages:
        (state / stage).mkdir(exist_ok=True)
        start = time.perf_counter()
        with ProcessPoolExecutor(max_workers=workers, initializer=initialize,
                                 initargs=((state, stage, stamp),),
                                 mp_context=mp.get_context("spawn")) as executor:
            size = 8 if stage == "exercises" else 1
            chunks = [range(i, min(i+size, n)) for i in range(0, n, size)]
            j = 0
            for block in executor.map(calculate_batch, chunks):
                j += len(block)
                if j == len(block) or j % 25 < size or j == n:
                    print(stage, j, "of", n, "seconds", round(time.perf_counter()-start, 1), flush=True)
        timings[stage] = {"seconds_this_pass": round(time.perf_counter()-start, 3),
                          "workers": workers, "stamp": stamp}
        save(out/"timing.json", timings)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--workers", type=int, default=3)
    p.add_argument("--stages", nargs="+", choices=["features", "forecast", "exercises"],
                   default=["features", "forecast", "exercises"])
    a = p.parse_args()
    assert 1 <= a.workers <= 4
    os.umask(0o077)
    run(a.out, a.workers, a.stages)
