#!/usr/bin/env bash
# Node 24, git, tar, taskset, a matching npm ci and Playwright's Chromium already installed.
set -euo pipefail
DIR=$(cd -- "$(dirname -- "$0")" && pwd)
SRC=$(cd -- "${1:?Supply a checkout with the pinned commit and dependencies}" && pwd)
PIN=c492a86edfe775454a7909daddbdea615b5893d3
export TMPDIR
TMPDIR=$(mktemp -d -p /dev/shm occ-XXXXXX)
trap 'rm -rf -- "$TMPDIR"' EXIT
cd "$TMPDIR"
git -C "$SRC" archive "$PIN" -- package.json package-lock.json packages/shared/{src,package.json} \
  packages/web/{src/reasoning,src/lib/obstruction.ts,package.json,test/game-question.test.ts,test/reasoning-positions.test.ts} | tar -x
mkdir -p node_modules/@chess-coach
ln -s ../../packages/shared node_modules/@chess-coach/shared
for dep in chessops vite vitest playwright; do ln -s "$SRC/node_modules/$dep" "node_modules/$dep"; done
cp "$DIR"/*.mjs .
export RAYON_NUM_THREADS=1 UV_THREADPOOL_SIZE=1
# One logical CPU for tests, timing process and browser descendants.
cpu=${CPU:-$(awk '/Cpus_allowed_list/{split($2,a,/[-,]/);print a[1]}' /proc/self/status)}
taskset -c "$cpu" node run.mjs "$PIN"
