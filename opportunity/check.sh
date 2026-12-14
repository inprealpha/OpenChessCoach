#!/usr/bin/env bash
set -euo pipefail
if [[ "$#" != 1 ]]; then
    echo "Pass a path to the installed OpenChessCoach checkout." >&2
    exit 2
fi
project="$(cd "$1" && pwd -P)"
here="$(cd "$(dirname "$0")" && pwd -P)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/trios-XXXXXX")"
echo "Writing the local replay in $scratch"
cd "$here"
cp trio.ts verify-trio.ts check-sweep.ts trios.json prefilter.jsonl "$scratch/"
ln -s "$project/node_modules" "$scratch/node_modules"
cd "$scratch"
node verify-trio.ts
node verify-trio.ts --json | python3 -B "$here/audit.py"
node check-sweep.ts
