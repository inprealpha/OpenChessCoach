#!/usr/bin/env bash
# All paths are local except the public reads in the preparation stage.
set -euo pipefail
umask 077
if [[ $# -lt 2 || "$1" == --help ]]; then
    echo 'Usage  bash run.sh {smoke|prepare|forecast|exercises|full|report} OUT [WORKERS]'
    echo 'A new OUT is required when switching between synthetic and real data.'
    exit 0
fi
mode="$1"
out="$2"
workers="${3:-3}"
here="$(cd "$(dirname "$0")" && pwd)"
root="${OCC_HOME:-/tmp/occ-runner}"
export OCC_REPO="${OCC_REPO:-$root/public}"
export OCC_MAIA="${OCC_MAIA:-$root/maia.onnx}"
export OCC_ENGINE="${OCC_ENGINE:-$root/occ-native/usr/games/stockfish}"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1
export PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
python="${PYTHON:-python3}"
(cd "$here" && sha256sum -c --quiet SHA256SUMS)
case "$mode" in
    smoke|prepare|forecast|exercises|full|report) ;;
    *) echo 'Unexpected mode' >&2; exit 2 ;;
esac
if [[ "$mode" == report ]]; then
    exec "$python" "$here/summarize.py" --out "$out"
fi
if [[ ! -f "$out/sample.json" ]]; then
    if [[ "$mode" == exercises ]]; then
        echo 'The prepared cohort and forecast checkpoints are required for this stage.' >&2
        exit 2
    fi
    opts=()
    if [[ "$mode" == smoke ]]; then
        opts+=(--smoke)
    elif [[ -n "${MEMORY_ARCHIVES:-}" ]]; then
        opts+=(--archives "$MEMORY_ARCHIVES")
    fi
    "$python" "$here/sample.py" --out "$out" "${opts[@]}"
fi
"$python" - "$out/sample.json" "$mode" <<'PY'
import json, sys
with open(sys.argv[1]) as f:
    sample = json.load(f)
if sample["synthetic"] != (sys.argv[2] == "smoke"):
    raise SystemExit("Use a separate output folder for each dataset")
PY
if [[ "$mode" == prepare ]]; then exit 0; fi
if [[ "$mode" != exercises ]]; then
    "$python" "$here/trial.py" --out "$out" --workers "$workers" --stages features forecast
    "$python" "$here/summarize.py" --out "$out"
    if [[ "$mode" == forecast ]]; then exit 0; fi
fi
"$python" "$here/trial.py" --out "$out" --workers "$workers" --stages exercises
"$python" "$here/summarize.py" --out "$out"
