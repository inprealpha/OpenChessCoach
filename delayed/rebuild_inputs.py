"""Restore input headers locally from the public CSV and the selection rebuild.

Without --write, compare digests in memory only. The optional target directory
must not exist. It will contain source IDs and complete games. Keep it private.
No network, searches, account access or name export are involved.
"""
from pathlib import Path
from hashlib import sha256
import argparse
import json
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'selection' / 'rebuild'))
import cohort
import chess

EXPECTED = {
    'grades.jsonl': '3267d573a22f2fa0ae301d9fb6db79c0725010862969f7b57605714f4e9e40a4',
    'prior.jsonl': '6ff1eef31815dacbbe565f606aa0d501cf2ed8e45ec92cbff9bb773dc020dd5c',
}


def sample(csv_path):
    original = cohort.record

    def headers(row, side):
        return dict(original(row, side), id=row['id'], time=row['increment_code'])

    # Retain two fields normally discarded by the public cohort script.
    cohort.record = headers
    try:
        a, b, _ = cohort.select(csv_path)
    finally:
        cohort.record = original
    return a, b


def restore(path, rows):
    with path.open('rb') as records:
        for g, raw in zip(rows, records, strict=True):
            cached = json.loads(raw)
            for key in ('player', 'game', 'band', 'side', 'rating', 'opponentRating'):
                assert g[key] == cached[key], key
            b = chess.Board()
            assert [m['uci'] for m in cached['moves']] == [b.push_san(s).uci() for s in g['moves'].split()]
            h = dict(player=g['player'], band=g['band'], game=g['game'],
                     split='development' if g['player'] < 16 else 'test',
                     id=g['id'], stamp=g['stamp'], side=g['side'], rating=g['rating'],
                     opponentRating=g['opponentRating'], winner=g['winner'], time=g['time'])
            # Keep the original JavaScript floating-point spelling.
            prefix = json.dumps(h, separators=(',', ':'), ensure_ascii=False).encode()[:-1]
            field = '[' + raw.split(b'"moves":[', 1)[1].decode()
            _, end = json.JSONDecoder().raw_decode(field)
            yield prefix + b',"moves":' + field[:end].encode() + b'}\n'


def fresh_grades(path, rows):
    """Restore the game keys required by the intent study in memory."""
    with path.open() as records:
        for g, raw in zip(rows, records, strict=True):
            cached = json.loads(raw)
            for key in ('player', 'game', 'band', 'side', 'rating', 'opponentRating'):
                assert g[key] == cached[key], key
            b = chess.Board()
            assert [m['uci'] for m in cached['moves']] == [b.push_san(s).uci() for s in g['moves'].split()]
            yield {**cached, 'id': g['id']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('csv', type=Path)
    parser.add_argument('selection', type=Path)
    parser.add_argument('--write', type=Path)
    args = parser.parse_args()
    first, _ = sample(args.csv)
    prior = args.selection / 'prior.jsonl'
    grades = args.selection / 'grades.jsonl'
    h = sha256()
    for line in restore(grades, first):
        h.update(line)
    actual = {'grades.jsonl': h.hexdigest(), 'prior.jsonl': sha256(prior.read_bytes()).hexdigest()}
    for name, digest in actual.items():
        print(name, digest, 'match' if digest == EXPECTED[name] else 'different')
    if actual != EXPECTED:
        raise SystemExit('The labels differ from this study. Keep the published cache unchanged.')
    if args.write:
        args.write.mkdir(exist_ok=False)
        with (args.write / 'grades.jsonl').open('xb') as fp:
            fp.writelines(restore(grades, first))
        shutil.copyfile(prior, args.write / 'prior.jsonl')
        print('Local-only archive written. Do not publish this directory.')


if __name__ == '__main__':
    main()
