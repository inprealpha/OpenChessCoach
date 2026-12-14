"""Retrieval of earlier positions in a simulated personal tactical archive."""
import argparse
import collections
import gzip
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import time

import chess
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import normalize
from dense import Encoder


ARCHIVE, VALID, TEST = 3000, 600, 1200
THEMES = ("fork", "pin", "skewer", "deflection", "discoveredAttack", "defensiveMove",
          "hangingPiece", "backRankMate", "advancedPawn", "sacrifice")
PIECES = ("none", "pawn", "knight", "bishop", "rook", "queen", "king")
CLOCK = time.perf_counter


def count_bucket(n):
    return str(min(3, n))


def square_band(s):
    return str(min(chess.square_file(s), 7 - chess.square_file(s))) + str(chess.square_rank(s))


def board_view(board):
    desc = {}
    squares = {}
    phrase = []
    label = {True: "our", False: "their"}
    for side in [True, False]:
        key = label[side]
        k = board.king(side)
        desc[key + "_king_rank"] = chess.square_rank(k).__str__()
        desc[key + "_king_band"] = square_band(k)
        phrase.append(key + " king " + chess.square_name(k))
        for piece in range(1, 7):
            ps = board.pieces(piece, side)
            if ps:
                desc[key + "_" + PIECES[piece]] = str(len(ps))
                if piece != 6:
                    phrase.append(str(len(ps)) + " " + PIECES[piece])
            for s in ps:
                squares[key + str(piece) + "_" + str(s)] = 1
                if piece == chess.PAWN:
                    rank = chess.square_rank(s)
                    if (side and rank >= 5) or (not side and rank <= 2):
                        desc[key + "_pawn_rank_" + str(rank + 1)] = 1
                        phrase.append("pawn on rank " + str(rank + 1))
                if piece == chess.KING:
                    continue
                if board.is_pinned(side, s):
                    desc[key + "_blocked_" + str(piece)] = 1
                    phrase.append(PIECES[piece] + " shielding king")
                if piece != 1 and board.is_attacked_by(not side, s) and not board.is_attacked_by(side, s):
                    desc[key + "_loose_" + str(piece)] = 1
                    phrase.append("unguarded " + PIECES[piece] + " attacked")
        safe = sum(1 for s in chess.scan_forward(chess.BB_KING_ATTACKS[k])
                   if not (board.occupied_co[side] & chess.BB_SQUARES[s]) and
                   not board.is_attacked_by(not side, s))
        desc[key + "_nearby"] = count_bucket(safe)
        phrase.append(str(safe) + " nearby safe squares")
        desc[key + "_castle"] = str(board.has_castling_rights(side))
    if board.is_check():
        desc["in_check"] = 1
        phrase.append("in check")
    return desc, squares, ", ".join(phrase) + "."


def line_view(board, solution):
    desc, phrase = {}, []
    for i, move in enumerate(solution[:5]):
        assert board.is_legal(move)
        key = str(i) + "_"
        side = board.turn
        p = board.piece_type_at(move.from_square)
        take = board.is_capture(move)
        captured = (board.piece_type_at(move.to_square) or chess.PAWN) if take else 0
        name = PIECES[p]
        desc[key + "piece"] = name
        desc[key + "take"] = PIECES[captured]
        desc[key + "destination"] = square_band(move.to_square)
        part = ("we " if side else "they ") + ("capture " + PIECES[captured] + " with " + name
                                                if take else "move " + name)
        if move.promotion:
            desc[key + "promotes"] = PIECES[move.promotion]
            part += " promote to " + PIECES[move.promotion]
        board.push(move)
        dest = move.to_square
        if board.is_check():
            desc[key + "check"] = 1
            part += " check"
            if board.is_checkmate():
                desc[key + "mate"] = 1
                part += " mate"
            if dest not in board.checkers():
                desc[key + "other_checker"] = 1
                part += " from another piece"
        if board.is_attacked_by(not side, dest):
            desc[key + "attacked"] = 1
            part += " under attack"
        targets = [board.piece_type_at(x) for x in board.attacks(dest)
                   if board.color_at(x) == (not side) and board.piece_type_at(x) != 1]
        if targets:
            desc[key + "targets"] = count_bucket(len(targets))
            for t in targets:
                desc[key + "hits_" + str(t)] = 1
            part += " threatening " + " and ".join(PIECES[t] for t in sorted(targets))
        phrase.append(part)
    return desc, ". ".join(phrase) + "."


def load_cases():
    data = gzip.decompress(Path(__file__).with_name("cases.json.gz").read_bytes())
    assert hashlib.sha256(data).hexdigest() == "1210765d417b76fed188ac06d84b87cb49e863f9c3c2a803acd4b1972cbc6863"
    rows = json.loads(data)
    cases, seen = [], set()
    for fen, uci, labels, rating in rows:
        old = chess.Board(fen)
        moves = uci.split()
        old.push_uci(moves[0])
        side = old.turn
        canonical = old if side else old.mirror()
        key = " ".join(canonical.fen().split()[:4])
        if key in seen:
            continue
        seen.add(key)
        solution = []
        for text in moves[1:]:
            m = old.push_uci(text)
            if not side:
                m = chess.Move(chess.square_mirror(m.from_square), chess.square_mirror(m.to_square),
                               promotion=m.promotion)
            solution.append(m)
        # White's copy is required since the validation above advanced old.
        canonical = chess.Board(key + " 0 1")
        desc, sq, text = board_view(canonical)
        line, moves_text = line_view(canonical.copy(), solution)
        label_set = set(labels.split())
        cases.append({"board": desc, "line": line, "squares": sq, "text": text,
                      "moves_text": moves_text, "tags": [int(t in label_set) for t in THEMES],
                      "key": key})
        if len(cases) == ARCHIVE + VALID + TEST:
            break
    assert len(cases) == ARCHIVE + VALID + TEST
    return cases, hashlib.sha256(data).hexdigest()


def formatted(x):
    return float(round(x, 5))


def quantile_ms(times):
    return {q: formatted(np.percentile(times, n) * 1000)
            for q, n in (("p50_ms", 50), ("p95_ms", 95))}


def wilson(n, d):
    if d == 0:
        return None
    z = 1.96
    den = 1 + z * z / d
    p = n / d
    center = (p + z * z / (2 * d)) / den
    hw = z * math.sqrt(p * (1 - p) / d + z * z / (4 * d * d)) / den
    return [formatted(center - hw), formatted(center + hw)]


def report(name, ids, scores, tags, latency, storage, extra=None):
    q = tags[ARCHIVE:]
    history = tags[:ARCHIVE]
    test = np.arange(len(q)) >= VALID
    supported = q.any(1) & test
    matched = (history[ids] * q[:, None, :]).any(2)
    matched[ids < 0] = False
    hits = matched[:, 0]
    val_scores = scores[:VALID]
    options = []
    for th in np.unique(val_scores):
        accept = val_scores >= th
        n = int(accept.sum())
        if n >= 30 and hits[:VALID][accept].mean() >= 0.8:
            options.append((n, float(th)))
    selected = max(options)[1] if options else float("inf")
    chosen = (scores >= selected) & test
    correct, shown = int(hits[chosen].sum()), int(chosen.sum())
    result = {
        "name": name, "hit1": formatted(hits[supported].mean()),
        "precision3": formatted(matched[supported].mean()),
        "hit3": formatted(matched[supported].any(1).mean()),
        "hit3_wilson95": wilson(int(matched[supported].any(1).sum()), int(supported.sum())),
        "nonempty_queries": int(supported.sum()),
        "accepted": shown, "accepted_correct": correct, "all_queries": TEST,
        "unsupported_accepted": int(((~supported) & chosen).sum()),
        "accepted_wilson95": wilson(correct, shown),
        "threshold": formatted(selected) if options else None,
        "index_bytes": int(storage), **latency,
        "by_theme_hit1": {t: formatted(history[ids[(q[:, j] == 1) & test, 0], j].mean())
                          if name != "none" else 0 for j, t in enumerate(THEMES)}
    }
    if extra:
        result.update(extra)
    print(name, "h1", result["hit1"], "p3", result["precision3"], "h3", result["hit3"],
          "released", correct, "/", shown, flush=True)
    return result


def lexical(texts):
    db = sqlite3.connect(":memory:")
    db.execute("create virtual table lookup using fts5(brief)")
    db.executemany("insert into lookup values (?)", ((t,) for t in texts[:ARCHIVE]))
    db.commit()
    stats = db.execute("pragma page_size").fetchone()[0] * db.execute("pragma page_count").fetchone()[0]
    ids, scores, times = [], [], []
    for text in texts[ARCHIVE:]:
        start = CLOCK()
        tokens = sorted(set(re.findall("[a-z0-9]+", text.lower())))
        expr = " OR ".join('"' + t + '"' for t in tokens)
        rows = db.execute("select rowid,rank from lookup where lookup match ? order by rank limit 3",
                          (expr,)).fetchall()
        ids.append([r[0] - 1 for r in rows])
        scores.append(-rows[0][1])
        times.append(CLOCK() - start)
    db.close()
    return np.array(ids), np.array(scores), quantile_ms(times), stats


def vectorize(dicts):
    tr = DictVectorizer(dtype=np.float32, sort=True)
    tr.fit(dicts[:ARCHIVE])
    return tr.transform(dicts)


def bytes_used(x):
    if isinstance(x, np.ndarray):
        return x.nbytes
    return x.data.nbytes + x.indices.nbytes + x.indptr.nbytes


def nearest(matrix):
    matrix = normalize(matrix)
    x, q = matrix[:ARCHIVE], matrix[ARCHIVE:]
    ix = x.T if isinstance(x, np.ndarray) else x.T.tocsr()
    ids, scores, times = [], [], []
    for j in range(q.shape[0]):
        start = CLOCK()
        d = q[j] @ ix
        d = d.ravel() if isinstance(d, np.ndarray) else d.toarray().ravel()
        ix3 = np.argsort(-d, kind="stable")[:3]
        ids.append(ix3)
        scores.append(d[ix3[0]])
        times.append(CLOCK() - start)
    return np.array(ids), np.array(scores), quantile_ms(times), bytes_used(ix)


def trained(matrix, tags):
    start = CLOCK()
    x, q = matrix[:ARCHIVE], matrix[ARCHIVE:]
    model = [LogisticRegression(C=1.0, max_iter=1000, solver="liblinear", random_state=14)
             .fit(x, y) for y in tags[:ARCHIVE].T]
    fit = CLOCK() - start
    w = np.vstack([m.coef_[0] for m in model]).astype("float32")
    b = np.array([m.intercept_[0] for m in model], dtype="float32")
    recent = np.array([np.flatnonzero(y)[-3:][::-1] for y in tags[:ARCHIVE].T])
    ids, preds, scores, times = [], [], [], []
    for j in range(q.shape[0]):
        start = CLOCK()
        logit = (q[j] @ w.T + b).ravel()
        pred = int(logit.argmax())
        ids.append(recent[pred])
        preds.append(pred)
        scores.append(1 / (1 + math.exp(-float(logit[pred]))))
        times.append(CLOCK() - start)
    test = tags[ARCHIVE + VALID:]
    valid = test.any(1)
    predicted = np.asarray(preds)[VALID:]
    hit = test[np.arange(len(test)), predicted]
    return np.array(ids), np.array(scores), quantile_ms(times), (w.nbytes + b.nbytes + recent.nbytes), {
        "fit_seconds": formatted(fit), "explicit_tag_accuracy_supported": formatted(hit[valid].mean()),
        "explicit_tag_accuracy_all": formatted(hit.mean())
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", type=Path, help="Folder with the optional pinned MiniLM files")
    p.add_argument("--out", type=Path, default=Path("cases-results.json"))
    args = p.parse_args()
    start = CLOCK()
    rows, digest = load_cases()
    stats = {"input_sha256": digest, "prepare_seconds": formatted(CLOCK() - start),
             "archive": ARCHIVE, "validation": VALID, "test": TEST,
             "methods": []}
    tags = np.asarray([r["tags"] for r in rows])
    stats["test_tag_counts"] = dict(zip(THEMES, tags[ARCHIVE + VALID:].sum(0).tolist()))
    results = stats["methods"]

    def add(name, payload):
        ids, scores, latency, size, *extra = payload
        results.append(report(name, ids, scores, tags, latency, size, *extra))
        args.out.write_text(json.dumps(stats, indent=2) + "\n")

    empty = np.zeros(TEST + VALID)
    add("none", (np.full((TEST + VALID, 3), -1), empty, {}, 0))
    add("recent", (np.tile(np.arange(ARCHIVE - 1, ARCHIVE - 4, -1), (TEST + VALID, 1)), empty, {}, 0))
    add("squares", nearest(vectorize([r["squares"] for r in rows])))
    encoder = Encoder(args.model) if args.model else None
    for phase in ("board", "line"):
        texts = [r["text"] + (" " + r["moves_text"] if phase == "line" else "") for r in rows]
        desc = [(r["board"] | r["line"]) if phase == "line" else r["board"] for r in rows]
        sparse = vectorize(desc)
        add(phase + "/fts", lexical(texts))
        add(phase + "/sparse", nearest(sparse))
        add(phase + "/tag-sparse", trained(sparse, tags))
        if not encoder:
            continue
        print("Embedding " + phase, flush=True)
        t = CLOCK()
        dense = encoder(texts)
        stats[phase + "_embedding_seconds"] = formatted(CLOCK() - t)
        sizes = [len(encoder.tokens(tx)) for tx in texts]
        stats[phase + "_wordpieces"] = {"mean": formatted(np.mean(sizes)), "max": max(sizes)}
        times = []
        for tx in texts[-80:]:
            t = CLOCK()
            encoder([tx])
            times.append(CLOCK() - t)
        stats[phase + "_single_query_embedding"] = quantile_ms(times)
        add(phase + "/dense", nearest(dense))
        add(phase + "/tag-dense", trained(dense, tags))


if __name__ == "__main__":
    main()
