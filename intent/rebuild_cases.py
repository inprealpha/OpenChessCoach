"""Check the archived intent cases using local selection rebuild outputs."""
from pathlib import Path
from collections import Counter
import argparse
import json
import sys

here = Path(__file__).resolve().parent
sys.path[:0] = [str(here / 'src'), str(here.parent / 'delayed')]
import sample
import posts
from rebuild_inputs import sample as cohorts, fresh_grades


def archived(name):
    return list(map(json.loads, (here / 'records' / name).read_text().splitlines()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('csv', type=Path)
    parser.add_argument('selection', type=Path)
    args = parser.parse_args()
    _, games = cohorts(args.csv)
    seen, earlier = set(), set()
    cases, positions = [], []
    stats = Counter()
    for game in fresh_grades(args.selection / 'fresh-grades.jsonl', games):
        options = sorted(sample.opportunities(game, stats))
        stats['supported'] += len(options)
        for _, board, case in options:
            if board in seen:
                continue
            cases.append(case)
            seen.add(board)
            break
        for row in posts.opportunities(game):
            key = row['history'], row['move']
            if key not in earlier:
                earlier.add(key)
                positions.append(row)
    assert len(games) == 256
    assert cases == archived('cases.jsonl')
    assert positions == archived('posts.jsonl')
    print('Screen counts', dict(stats))
    print('Reproduced', len(cases), 'cases and', len(positions), 'knight placements.')


if __name__ == '__main__':
    main()
