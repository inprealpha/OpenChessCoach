#!/usr/bin/env bash
# Recompute in RAM. Compare to the checked-in counts or export to a new directory.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(realpath "${1:?pass the repository}")
archive=$(realpath "${2:?pass the compressed PGN}")
export PYTHONDONTWRITEBYTECODE=1
export TMPDIR=$(mktemp -d -p /dev/shm occ-XXXXXX)
[[ "$TMPDIR" == /dev/shm/occ-?????? ]]
trap 'rm -rf -- "$TMPDIR"' EXIT
before=0526e34a39a4e68767cfde18c24aba2b1a124416
after=25fbefac5865d44adf2f34b0ed95613eb7a1236c
archive_sha=aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635
printf '%s  %s\n' "$archive_sha" "$archive" | nice -n 16 sha256sum --check --status
git -C "$repo" diff --quiet "$before" "$after" -- packages/{shared,backend} package-lock.json
for rev in "$before" "$after"; do
  target="$TMPDIR/$rev"
  mkdir -p "$target/node_modules/@chess-coach"
  nice -n 16 git -C "$repo" archive "$rev" packages/shared/{src,package.json} \
    packages/backend/{src/engine/node-engine.ts,package.json} \
    packages/web/{src/lib/obstruction.ts,src/reasoning/{positions.ts,data.json},package.json} \
    | tar -xf - -C "$target"
  ln -s ../../packages/shared "$target/node_modules/@chess-coach/shared"
  for mod in chessops stockfish; do
    ln -s "$repo/node_modules/$mod" "$target/node_modules/$mod"
  done
done
nice -n 16 zstd -dcq "$archive" | nice -n 16 python3 -B -X utf8 "$here/select_panel.py" >"$TMPDIR/panel.json"
for depth in 10 14; do
  nice -n 16 node "$here/replay.mjs" "$TMPDIR" "$before" "$after" "$depth" "$archive_sha" >"$TMPDIR/summary-$depth.json"
done
nice -n 16 node "$here/overlap.mjs" "$TMPDIR" >"$TMPDIR/overlap.json"
files=(summary-10.json summary-14.json overlap.json)
if [[ -n "${3:-}" ]]; then
  mkdir -- "$3"
  for file in "${files[@]}"; do cp "$TMPDIR/$file" "$3/"; done
else
  for file in "${files[@]}"; do diff -u "$here/$file" "$TMPDIR/$file"; done
  echo "Both summaries and overlap matched." >&2
fi
