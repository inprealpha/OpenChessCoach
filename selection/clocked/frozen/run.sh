#!/usr/bin/env bash
# Offline scoring after the one-time download of the pinned native evaluator.
set -euo pipefail
umask 077
if [[ ${1:-} == --help ]]; then
  echo 'bash run.sh [--workers 1..8] [--part 1/2] [--out PATH] [--smoke]'
  echo 'Defaults use four workers, a single 1/1 part, and ./results'
  exit 0
fi
here="$(cd "$(dirname "$0")" && pwd)"
root="${OCC_HOME:-/tmp/occ-runner}"
export OCC_REPO="${OCC_REPO:-$root/public}"
export OCC_MAIA="${OCC_MAIA:-$root/maia.onnx}"
export OCC_ENGINE="${OCC_ENGINE:-$root/occ-native/usr/games/stockfish}"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
(cd "$here" && sha256sum -c --quiet SHA256SUMS)
check() {
  printf '%s  %s\n' "$1" "$2" | sha256sum -c --quiet -
}
[[ "$(git -C "$OCC_REPO" rev-parse HEAD)" == 992c0481cd344c590e56a1692b4985f7225dc946 ]] || { echo 'Use the pinned 992c048 checkout'; exit 1; }
check 738c220e208f12d3ec1b65b85ed6f03235d317d508b34cbd58603a6f9591d2f8 "$OCC_REPO/package-lock.json"
check 10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9 "$OCC_MAIA"
if [[ ! -f "$OCC_ENGINE" ]]; then
  [[ "$OCC_ENGINE" == "$root/occ-native/usr/games/stockfish" && "$(uname -m)" == x86_64 ]]
  mkdir -p "$root/occ-native"
  deb="$root/occ-native/stockfish.deb"
  curl --fail --location --retry 3 --silent --show-error --max-time 300 \
    -o "$deb" 'https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_17-1_amd64.deb'
  check 05a3fc698931f7b8c5faf8cdf3e2212e2bb971ce35d468085570d6f025e57ea1 "$deb"
  dpkg-deb -x "$deb" "$root/occ-native"
fi
check 38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6 "$OCC_ENGINE"
exec node "$here/queue.mjs" "$@"
