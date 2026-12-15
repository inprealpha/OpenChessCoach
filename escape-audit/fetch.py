"""Linux helper. Keep the pinned project, reference library and one archive in tmpfs."""
from hashlib import sha256
import os
from pathlib import Path
import subprocess
import sys
import tempfile

project, month = sys.argv[1:]
if month not in ('2014-09', '2015-09'):
    raise SystemExit('Use YYYY-MM for one study month')
revision = 'c492a86edfe775454a7909daddbdea615b5893d3'
reference = 'https://files.pythonhosted.org/packages/93/09/7d04d7581ae3bb8b598017941781bceb7959dd1b13e3ebf7b6a2cd843bc9/chess-1.11.2.tar.gz'
filename = f'lichess_db_standard_rated_{month}.pgn.zst'

def fetch(url, target):
    subprocess.run(['curl', '-q', '-fsSL', '--retry', '2', '--max-time', '480', url,
                    '-o', target], check=True)

with tempfile.TemporaryDirectory(prefix='reply-', dir='/dev/shm') as tmp:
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
    package = root / 'chess.tar.gz'
    fetch(reference, package)
    if sha256(package.read_bytes()).hexdigest() != 'a8b43e5678fdb3000695bdaa573117ad683761e5ca38e591c4826eba6d25bb39':
        raise SystemExit('Reference package checksum mismatch')
    subprocess.run(['tar', '-xzf', package, '-C', tmp, 'chess-1.11.2/chess/__init__.py'], check=True)
    archive = root / filename
    fetch(f'https://database.lichess.org/standard/{filename}', archive)
    print(month, archive.stat().st_size, 'compressed bytes', file=sys.stderr)
    env = dict(os.environ, PYTHONPATH=str(root / 'chess-1.11.2'), PYTHONDONTWRITEBYTECODE='1')
    subprocess.run(['node', '--max-old-space-size=1800', Path(__file__).with_name('test.mjs'),
                    root, month, archive], check=True, env=env)
