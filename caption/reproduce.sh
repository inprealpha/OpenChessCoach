#!/usr/bin/env bash
set -euo pipefail
if [[ "$#" != 1 ]]; then
  echo 'Pass the path to an OpenChessCoach checkout with its Node dependencies installed.' >&2
  exit 2
fi
project="$(cd "$1" && pwd -P)"
here="$(cd "$(dirname "$0")" && pwd -P)"
work="$(mktemp -d "${TMPDIR:-/tmp}/caption-XXXXXX")"
printf 'Output directory %s\n' "$work"
cd "$here"
sha256sum --check sources.sha256
cp src/* "$work/"
cd "$work"
ln -s "$project/node_modules" node_modules
node_modules/.bin/tsc --types node --strict --noUncheckedIndexedAccess --allowImportingTsExtensions --moduleResolution bundler --module esnext --target es2023 --skipLibCheck --noEmit reply-note.ts reply-note.test.ts
node_modules/.bin/vitest run reply-note.test.ts
node replay.mjs "$here/positions.jsonl.gz"
sha256sum --check "$here/emitted.sha256"
python compact_audit.py
python audit.py development
status=0
python audit.py test || status=$?
# Preserve the frozen checker's single exception. Only the recorded bare-kings
# continuation is expected. No other failure may pass this gate.
[[ "$status" == 1 ]]
python - <<'PY'
import json
err=json.load(open('test.audit.json'))['errors']
assert len(err)==1 and err[0][0]==109 and err[0][1][1]==['Qxf3+','Kxf3','Ke7']
assert 'before.outcome(' in err[0][-1]
PY
python supplement.py
printf 'Both probes reproduced. See %s for the captions, denominators and audit.\n' "$work"
