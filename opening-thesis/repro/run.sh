#!/usr/bin/env bash
# Rebuild the anonymized research tables and compact offline deck on one CPU.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${JAN:?provide an absolute path to the January 2013 rated standard .pgn.zst}"
: "${MAR:?provide an absolute path to March 2013}"
: "${MAY:?provide an absolute path to May 2013}"
: "${OCC_SF:?provide the Stockfish 17.1 binary}"
: "${OCC_REPO:?provide the source checkout with its dependencies installed}"
: "${OCC_MAIA:?provide Maia 3 5M ONNX weights}"
unset CACHE ANCHOR PROVE DEPTH
export PYTHONHASHSEED=0 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
export OCC_ADAPTER="$here/official.mjs"
cpu="${CPU:-$(python3 -c 'import os;print(min(os.sched_getaffinity(0)))')}"
single_cpu_python() { nice -n 15 taskset -c "$cpu" python3 -u "$here/$1.py" "${@:2}"; }
work="${1:?provide an empty scratch directory}"
mkdir -p "$work"
cd "$work"
if [[ -n "$(find . -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
  printf '%s\n' 'Please use an empty directory so stale caches cannot influence the checks.' >&2
  exit 1
fi
printf '%s  %s\n' \
  aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635 "$JAN" \
  89da64fc3c1fe3bfd571d7f626232189f3259aa728b46ea81e5cb8f3fdb34b9e "$MAR" \
  f044607c9f565831524dbedfd474100c8604dba008600bfaf1b7a48ced74c17b "$MAY" \
  10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9 "$OCC_MAIA" | sha256sum --check
cp "$here/planned.json" .
ARCHIVE="$JAN" CACHE=rows.gz ANCHOR=2013.01.16 single_cpu_python corpus --extract
ARCHIVE="$MAR" CACHE=mar.gz ANCHOR=2013.03.16 single_cpu_python corpus --extract
ARCHIVE="$MAY" CACHE=may.gz ANCHOR=2013.05.16 single_cpu_python corpus --extract
single_cpu_python screen --prepare
single_cpu_python challenge --build
single_cpu_python study jan 15 --make
single_cpu_python study mar 15 --make
single_cpu_python human --build
single_cpu_python readiness --build
single_cpu_python memory --build
single_cpu_python followup
single_cpu_python transfer --make --verify
single_cpu_python pressure_memory
single_cpu_python sensitivity
single_cpu_python proofs 160000 850000
single_cpu_python cross --make
PROVE='78-80 4-64 1-21 31-86 49-232 103-334 244-293 french-bishop caro-bishop e4-knight sicilian-knight queens-bishop italian-black black-fianchetto sicilian-e5 caro-queen centre-bishop italian-scotch' single_cpu_python certify --run
single_cpu_python probes
single_cpu_python choose
cp selection.json calculated-selection.json
cp "$here/selection.json" frozen-selection.json
python3 -c 'import json; assert json.load(open("calculated-selection.json"))==json.load(open("frozen-selection.json"))'
single_cpu_python accept
single_cpu_python common
single_cpu_python build_deck
cp probes.json release/
single_cpu_python audit
single_cpu_python coverage may
single_cpu_python answers
single_cpu_python tradeoff
single_cpu_python next_game
single_cpu_python next_game --adjacent
single_cpu_python witnesses
single_cpu_python forward
single_cpu_python receipt
single_cpu_python residual
single_cpu_python copying
single_cpu_python history_depth
single_cpu_python repeated
single_cpu_python robust
single_cpu_python stress --sound
cp readiness.json memory.json performance.json transfer.json pressure-memory.json coverage.json robust.json probes.json common.json sensitivity.json forward.json answers.json tradeoff.json next-game.json next-adjacent.json witnesses.json receipt.json residual.json copying.json history-depth.json repeated.json stress.json release/
single_cpu_python index_cards
single_cpu_python review
single_cpu_python replay --directory release --budget 160000 > release/replay-160k.json
printf '%s\n' 'The aggregate JSON files, audited deck, proofs and reciprocal-pair table are in release/.'
