# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rebuild the archival evidence from explicitly supplied public files."""
from argparse import ArgumentParser
from pathlib import Path
import hashlib
import json
import os
import subprocess
import sys

SCRIPTS = Path(__file__).resolve().parent
DIGESTS = {
    'jan': 'aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635',
    'feb': 'c136acdf343293c45252906fee91e3b561fb26a936979f52dbe04bb649a2fd86',
    'maia': '10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9',
}


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--jan', type=Path, required=True, help='January 2013 standard rated .pgn.zst')
    parser.add_argument('--feb', type=Path, required=True, help='February 2013 standard rated .pgn.zst')
    parser.add_argument('--maia', type=Path, required=True, help='Maia-3 5M ONNX export')
    parser.add_argument('--cache', type=Path, required=True, help='new or previously initialized working directory')
    parser.add_argument('--stockfish', type=Path, help='Stockfish 17.1 binary, enables the full engine audit')
    args = parser.parse_args()
    for name, expected in DIGESTS.items():
        if sha(getattr(args, name)) != expected:
            parser.error(f'Unexpected SHA-256 for {name}. See REPLAY.md for the public source.')
    cache = args.cache.resolve()
    cache.mkdir(exist_ok=True, parents=True)
    marker = cache / 'run-inputs.json'
    fingerprint = dict(DIGESTS, engine=sha(args.stockfish) if args.stockfish else None)
    if marker.is_file():
        if json.loads(marker.read_text()) != fingerprint:
            parser.error('Inputs differ from the existing run. Choose a fresh cache directory.')
    elif any(cache.iterdir()):
        parser.error('Please supply a new empty directory or a matching run cache.')
    else:
        marker.write_text(json.dumps(fingerprint, indent=2) + '\n')
    env = os.environ.copy()
    env.update(TESTBED_PGN=str(args.jan.resolve()), TESTBED_FEB=str(args.feb.resolve()),
               TESTBED_MAIA=str(args.maia.resolve()), OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1',
               MKL_NUM_THREADS='1', PYTHONDONTWRITEBYTECODE='1')
    if args.stockfish:
        env['TESTBED_SF'] = str(args.stockfish.resolve())

    def run(name, *argv):
        print(f'Running {name}', flush=True)
        subprocess.run([sys.executable, '-u', str(SCRIPTS / f'{name}.py'), *argv],
                       env=env, cwd=cache, check=True)

    if args.stockfish:
        run('bank')
        run('fullbank')
    else:
        run('bank', '8', '0')
    for step in ('policy', 'evaluate', 'rating', 'economy', 'january_rule', 'replication', 'reach'):
        run(step)
    run('history', '--output', 'history.json')
    if args.stockfish:
        for step in ('prospective', 'guard', 'sameboard', 'deep', 'illustrate', 'followbank', 'secondary',
                     'natural', 'outcomes', 'response', 'history_model', 'timing'):
            run(step)
    print('Replay complete. The aggregate JSON files are in the cache directory.')


if __name__ == '__main__':
    main()
