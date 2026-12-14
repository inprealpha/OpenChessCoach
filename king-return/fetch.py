"""Linux runner. Read the pinned Git tree, use installed chessops and keep PGN bytes in tmpfs."""
from pathlib import Path
import subprocess
import sys
import tempfile

project, month = sys.argv[1:]
if month not in ('2014-09', '2015-09'):
    raise SystemExit('Use YYYY-MM for one study month')
revision = 'bb18e3be207201250e967462b7b4f3507d0c7429'
filename = f'lichess_db_standard_rated_{month}.pgn.zst'
with tempfile.TemporaryDirectory(prefix='stay-', dir='/dev/shm') as tmp:
    root = Path(tmp)
    tree = subprocess.check_output(['git', '-C', project, 'archive', revision, 'package-lock.json',
        'packages/shared/package.json', 'packages/shared/src', 'packages/web/package.json',
        'packages/web/src/lib/obstruction.ts', 'packages/web/src/reasoning/positions.ts',
        'packages/web/src/reasoning/data.json'])
    subprocess.run(['tar', '-x', '-C', tmp], input=tree, check=True)
    modules = root / 'node_modules'
    (modules / '@chess-coach').mkdir(parents=True)
    (modules / '@chess-coach/shared').symlink_to(root / 'packages/shared')
    (modules / 'chessops').symlink_to(Path(project).resolve() / 'node_modules/chessops')
    subprocess.run(['node', '--input-type=module', '-e',
                    "import './packages/web/src/reasoning/positions.ts'"], check=True, cwd=tmp)
    archive = root / filename
    subprocess.run(['curl', '-q', '-fsSL', '--retry', '2', '--max-time', '480',
                    f'https://database.lichess.org/standard/{filename}', '-o', archive], check=True)
    print(month, archive.stat().st_size, 'compressed bytes', file=sys.stderr)
    subprocess.run(['node', '--max-old-space-size=1800', Path(__file__).with_name('test.mjs'),
                    root, month, archive], check=True)
