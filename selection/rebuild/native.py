"""Native sensitivity checks. Requires chess==1.11.2 and a local UCI engine."""

import argparse
import json
from pathlib import Path

import chess
import chess.engine
from selection import (
    SEVERE,
    additional,
    evaluate,
    fixed,
    horizon,
    key,
    load_games,
    rows,
    turns,
    wc,
)


def tasks(folder, study):
    repeat = study in ("repeat", "horizon")
    g, q = load_games(folder, repeat)
    if study == "horizon":
        for r in horizon(g)[0]:
            yield r["id"], r
        return
    base = turns(g, q)
    other = {}
    if study == "extras":
        rate = json.loads((folder / "requests.json").read_text())["omittedRate"]
        for name in ("picks10.jsonl", "picks14.jsonl", "controls14.jsonl", "probe.jsonl"):
            path = folder / name
            if path.exists():
                for r in rows(path):
                    extra = other.setdefault(r["i"], set())
                    extra.update(x for x in r.get("selected", {}).values() if x is not None)
                    for k in ("warm", "neutral", "cheap", "probed", "once"):
                        if r.get(k):
                            extra.add(r[k])
    for i, seq in enumerate(base):
        if repeat:
            plies = {x.ply for x in seq if x.test}
        else:
            plies = set(fixed(i, seq).values()) - {None}
            if study == "extras":
                plies = (set(additional(seq, rate).values()) | other.get(i, set())) - plies
        if plies:
            yield i, (g[i], plies)


def native(engine, study, source, dest, verify, limit):
    def search(b, nodes):
        engine.configure({"Clear Hash": None})
        analysis = engine.analyse(chess.Board(b.fen()), chess.engine.Limit(nodes=nodes))
        s = analysis["score"].pov(b.turn)
        return analysis["pv"][0].uci(), s

    def value(b):
        if b.is_checkmate():
            return -2100, None
        if b.is_game_over() or b.is_repetition(3):
            return 0, None
        best, score = search(b, 180000)
        if score.is_mate():
            m = score.mate()
            v = (21 - min(10, abs(m))) * 100 * (1 if m > 0 else -1)
        else:
            v = score.score()
        return v, best

    def high(fen):
        u, s = search(chess.Board(fen), 300000)
        return dict(u=u, score={"mate": s.mate()} if s.is_mate() else {"cp": s.score()})

    known = {}
    if dest.exists():
        for r in rows(dest):
            k = r["id"] if study == "horizon" else (r["player"], r["game"], r["ply"])
            assert k not in known
            known[k] = r
    done = 0

    def record(k, r):
        nonlocal done
        if verify:
            expect = known[k]
            if study == "horizon":
                for t in ("start", "after"):
                    assert r[t] == {a: expect[t][a] for a in r[t]}
            else:
                assert r == expect
        else:
            with dest.open("a") as stream:
                print(json.dumps(r), file=stream)
        done += 1
        if done % 100 == 0:
            print(study, done, flush=True)

    for i, task in tasks(source, study):
        if study == "horizon":
            if verify or i not in known:
                record(i, dict(id=i, start=high(task["f"]), after=high(task["t"])))
        else:
            game, plies = task
            p, j, mov = game["player"], game["game"], game["moves"]
            b = chess.Board()
            cache = {}

            def cached(board, cache=cache):
                if board.ply() not in cache:
                    cache[board.ply()] = value(board)
                return cache[board.ply()]

            for m in mov:
                ply = m["ply"]
                k = p, j, ply
                if ply in plies and (verify or k not in known):
                    assert key(b.fen()) == key(m["fenBefore"]) and m["side"] == game["side"]
                    prior, best = cached(b)
                    assert best is not None
                    child = b.copy()
                    child.push_uci(m["uci"])
                    played = -cached(child)[0]
                    top = m["uci"] == best or child.is_checkmate()
                    err, sev, harm = evaluate(prior, played, top, played >= 1100)
                    escape = None
                    if (sev or m["grade"] in SEVERE) and ply < len(mov):
                        child.push_uci(mov[ply]["uci"])
                        escape = wc(cached(child)[0]) >= wc(prior) - 0.05
                    record(
                        k,
                        dict(
                            player=p,
                            game=j,
                            ply=ply,
                            skipped=False,
                            prior=prior,
                            played=played,
                            top=top,
                            severe=sev,
                            error=err,
                            harm=harm,
                            escape=escape,
                        ),
                    )
                if limit and done >= limit:
                    break
                b.push_uci(m["uci"])
        if limit and done >= limit:
            break
    print(study, "verified" if verify else "new", done)


if __name__ == "__main__":
    paths = {
        "repeat": "independent-test",
        "fixed": "fresh-native",
        "extras": "supplement",
        "horizon": "hz-ref",
    }
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("stockfish", type=Path)
    parser.add_argument("study", choices=paths)
    parser.add_argument("--verify", action="store_true")
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    engine = chess.engine.SimpleEngine.popen_uci(str(args.stockfish.resolve()), timeout=240)
    try:
        print(engine.id.get("name"))
        engine.configure({"Threads": 1, "Hash": 16})
        native(
            engine,
            args.study,
            args.folder,
            args.folder / (paths[args.study] + ".jsonl"),
            args.verify,
            args.limit,
        )
    finally:
        engine.quit()
