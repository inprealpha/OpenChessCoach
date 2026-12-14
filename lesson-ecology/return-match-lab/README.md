# Return Match experiment files

All positions and game fragments are constructed. No private games, human learning observations, model weights, chess engine binaries or tablebase files are included. The standalone HTML uses hand-drawn SVG pieces and recorded first-move probabilities. It has no network dependency.

## Check the arithmetic offline

With Python 3.12, run these commands in this directory. Use a clean copy because some optional scripts update their output files.

```sh
python audit.py
python cluster.py
python selection.py
```

The first two scripts use only the standard library and saved outputs. The third enumerates hypothetical binomial outcome distributions and refreshes `selection.csv`. No population effect is estimated. The two count differences compare equally sized treatment and control groups on each of two treatment directions. A randomly broken tie contributes a half. The conservative decision requires nonnegative observed differences in both directions and a combined excess of at least the ceiling of 1.645 times the square root of n, where n is per arm per direction. This is a design illustration only, without a guarantee of a particular false-positive rate.

- `contrasts.json` retains the 46 selected paired positions, indexed by their zero-based row in the original fixed-seed search. D means an immediate trade draws, W means it is the only win. Both positions start winning for White.
- `inputs.json` maps the paired inputs to `jobs.json` and `maia.json`. Each input row contains starting FEN, legal move history and equal rating parameters for both sides. The model adapter pads short histories with the earliest FEN. `effects.py` refreshes `effects.csv`. `pre.json` and `early.json` provide a history sensitivity check from earlier boards.
- `mid_deep.csv` contains the final opening experiment, one row per possible immediate exchange, including two offers with two different captures each. Group by position and offered move before counting opportunities. Columns ending in 16000, 80000 and 320k are separate Stockfish searches at those node caps. Scores are from White's side. The signed Black opportunity cost is the offered move's score minus the best unrestricted score. The signed White exchange cost is the best unrestricted score minus the forced trade score. Small negative values can result from independent searches. The first two passes determine `safe` and `costly`. The third checks survivors, leaving empty cells for rejections. These screens are engineering choices, not chess truths.
- `verified.json` gives the final game-tree audit. Graph edges count choices at unique nodes, not independent observations or complete games.

## Rebuild the demonstration

The optional rebuild uses [python-chess](https://python-chess.readthedocs.io/en/latest/) and 20 public [Syzygy WDL files](https://tablebase.lichess.ovh/tables/standard/3-4-5-wdl/) totaling about 20 MiB. The download script checks the SHA-256 values in `wdl-sha256.txt`. You can also provide those files yourself under `tables/`. Work in an isolated Python environment.

```sh
python -m pip install chess==1.11.2
python fetch_tables.py
python check_examples.py
python compile.py
python check_tree.py
python pack.py
```

The first audit checks the six PGN game trees, the stalemate and the two illustrated attacks. The second checks every reachable player node, all legal moves, SAN, every Black reply and the exact result at each edge. The compiler stores the legal actions for three White turns, ending early on termination. A Black continuation maximizes the win/draw/loss result, then avoids immediate mate, prefers better immediate material after a possible reply, and uses deterministic chess heuristics for remaining ties. This is a demonstration opponent. It has no claim to rating fidelity. No runtime engine is embedded.

The longer, optional search is deterministic with CPython 3.12.14 and chess 1.11.2. It samples 250,000 seed tuples, explores adjacent king squares, tests up to five shuffled rook origins and enumerates legal pre-offer origins. One seed can produce multiple candidate pairs. The procedure is not uniform over chess positions.

```sh
python pairfinder.py 250000 > p.out
python select_pairs.py
python make_maia.py
python pre.py
python middles.py
```

The selected output is checked against the supplied 46 records. The opening prefixes are authored directly in `middles.py`. They are labels for example lines and are not prevalence-weighted.

## Optional rerun with local models

The included measurements used [OpenChessCoach](https://github.com/inprealpha/OpenChessCoach) revision `992c0481cd344c590e56a1692b4985f7225dc946`, its local Maia-3 5M ONNX adapter, Node 24.22.3 and one inference thread. Provide a dependency-installed checkout and the corresponding [ONNX file](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx) if rerunning. The wrapper verifies SHA-256 `10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9`. Set `OCC_REPO` and `OCC_MAIA` to those local paths. The supplied recorded model outputs make this step optional.

```sh
node maia.mjs jobs.json > maia.json
node maia.mjs pre.json > early.json
node maia.mjs middlejobs.json > middlep.json
python effects.py
```

For opening scores, set `STOCKFISH` to [Stockfish 17.1](https://stockfishchess.org/) or make that binary available as `stockfish`. The scripts use one thread, a 16 MiB hash, a fresh game for each search and a node cap. Results can move with builds and search settings. `followjobs.json` and the corresponding probabilities are included.

```sh
python middleeval.py
node maia.mjs followjobs.json > followp.json
python summarize_middle.py
python deep.py
python audit.py
```

## Browser checks

`smoke.cjs` and `geometry.cjs` are optional Playwright checks. They expect the rebuilt `return-match.html` in this folder and an installed Playwright package with matching Chromium and WebKit browser binaries. They write screenshots to the current directory. The WebKit tests approximate the visible Safari viewport and do not emulate the browser controls themselves.

```sh
ENGINE=wk node smoke.cjs
ENGINE=wk node geometry.cjs
ENGINE=chrome node smoke.cjs
ENGINE=chrome node geometry.cjs
```

The mobile test runs a 393 by 659 CSS-pixel WebKit page at device scale factor three. The wider test checks mouse dragging and keyboard input. Geometry checks also run all four opponent modes for the 20 starts in script, with random branches in the two sampled modes. The number of skipped opportunities will vary, as it should.

## Dependencies and rights

Use the upstream licensing terms when redistributing third-party dependencies. [Maia-3](https://github.com/CSSLab/maia3) is separate from the recorded predictions. This archive carries original application code, experiment scripts, generated positions, score outputs, checksums and documentation. No dependency installation is required for the supplied playable standalone file.
