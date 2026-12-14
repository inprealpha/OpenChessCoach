# Reproducing the clocked comparison

## Verify the decision offline

From this directory, run the following with Python 3.11 or later and GNU sha256sum. The quick check requires only the standard library. Leave Python assertions enabled.

```sh
sha256sum -c --quiet SHA256SUMS
python3 -B check.py
```

[The checker](check.py) uses [64 cell totals](cells.csv) and compares the results with the [locked report](evidence.json). It verifies the sample counts, paired differences, descriptive speed, band and month contrasts, observed mixture, and the three planned intervals. It does not require moves, identities, clocks, model files or the chess application. Regenerate the public [tables](TABLES.md) and [chart](gains.svg) with `python3 -B tables.py` and `python3 -B figure.py`.

### What the counts establish

Each cell contains 20 matched assignments. A positive sign means that only half credit found the outcome. A negative sign means only the existing selector did. Other assignments have sign zero. The checker uses integer multinomial counts to obtain the distribution of the sum for 20 draws with replacement in each cell. It convolves the 64 distributions, then reads the first counts reaching 2.5% and 97.5% cumulative weight. This is an independent implementation of the frozen bootstrap.

| Contrast | Net count | 95% interval in counts | Denominator |
|---|---:|---:|---:|
| Inaccuracy or worse | +64 | +45 to +84 | 1,280 |
| Mistake or worse | +56 | +37 to +75 | 1,280 |
| Error contribution with both turns above 30 seconds | +62 | +43 to +81 | 1,280 |

For the last contrast, the two signed counts come from pairs with both turns above 30 seconds. The remaining assignments are kept at zero. The counts in the CSV are sufficient for those paired intervals. Checking the original position selection or engine grades requires a full rebuild.

The CSV lists each month, speed and rating band. Bands 0 through 3 mean below 1200, 1200–1499, 1500–1799 and 1800+. The `eligibleSides` column counts game sides before balancing and after historical exclusions. The `same` column counts identical turns. Columns ending with `Only` are discordances for that outcome. Fields prefixed with `ample` refer to turns above 30 seconds under both rules. Counts per cell are aggregate statistics. No row identifies a player, a game, a move or an individual clock reading.

## What was frozen

The [protocol](frozen/PROTOCOL.md), sampler, search code, adjudicator, forecast rules, analysis, sample and clock digests were fixed locally before any modern search. This was a local freeze, with no public timestamp authority. The [original checksum list](frozen/LOCK.sha256) includes private files. It is preserved for comparison. Use the separate release checksum list in the quick check.

| Object | SHA-256 |
|---|---|
| Original checksum list | `4884ae52a32dcf4b6515ca67d2abfdbe322ee3f27a10d60a65137e3ab789afec` |
| Protocol | `ac7ab88fc51b8722a13f31e85a77031ef7de8fd79857f67b3347ee4743501034` |
| Original private compute archive | `65f58e8f81544f0aa0bafa7471f5f83913acf07afee29d84ec3f2300dc2dfd2c` |
| Complete run stamp | `8b0d717f061426fec9bb3563b7c9fd2846da0c4c58903f10414081ea584d590a` |
| Original private result packet | `6366fd179040cbca76df3194fe7ce041d6879d044b3aa788b9d616a48c0bb04a` |
| Public aggregate report | `81915ca369fc0fd37b766ec62b3d3cde0c7a0cfd86ecbf0ab5b33a4f69f00aa7` |

The public helpers outside `frozen/`, including the independent checker and source audit, were written after scoring. They do not change the frozen analysis. The original private launcher’s explanatory README and two smoke games are omitted. Neither enters the study run stamp. The public [preparation script](prepare.py) makes a private checksum list for the remaining files, retaining their original digests. The launcher and reporting code remain unchanged.

## Rebuild from public sources

Use a new private working directory outside the publication tree. The public archives include usernames. Move sequences can identify games even after removing usernames. Keep the downloaded data, generated inputs, checkpoints and result packets in that private directory.

1. Obtain the [earlier public CSV](https://github.com/gevorgmarg1/chess-game-dataset-lichess/blob/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212/games.csv), retaining its line endings, and the [January 2013 rated standard archive](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst). The sampler checks both digests. Install Python’s zstandard package. The original build used version 0.25.0.
2. Use Linux x86-64, Node 24, Bash, Git, curl, dpkg-deb and sha256sum. Obtain a clean [OpenChessCoach checkout at 992c048](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946) and the [Maia-3 5M model](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx). The recorded run used Node v24.22.1.
3. Set absolute paths below. The [frame downloader](frozen/fetch.py) requests 80 MB total across eight [official Lichess archives](https://database.lichess.org/) released under CC0. It retains about 38 MB of complete checksummed pzstd frames. The [manifest](frozen/frames.json) gives the exact source URLs, byte ranges and frame hashes. The sampler verifies the selected frame digests. Full monthly files are unnecessary.

```sh
umask 077
export WORK=/absolute/path/to/private-work
export OCC_REPO=/absolute/path/to/OpenChessCoach
export OCC_MAIA=/absolute/path/to/maia3-5m.onnx
export OCC_HOME="$WORK/runtime"
mkdir -p "$WORK"
(cd "$OCC_REPO" && npm ci)
python3 -B frozen/fetch.py "$WORK/frames"
python3 -B prepare.py /path/to/games.csv /path/to/month.zst "$WORK/frames" "$WORK/kit"
python3 -B audit.py "$WORK/frames" "$WORK/kit" > "$WORK/metadata.json"
cmp metadata.json "$WORK/metadata.json"
```

[The audit](audit.py) independently matches selected games by source month, both ratings and movetext. It checks the event pool against the time control and computes the player’s clock by full-move number and side. The [aggregate audit](metadata.json) found all 1,280 event labels consistent with their time controls and verified all 38,009 possible pre-turn clocks. The two checks address rating-pool interpretation and temporal alignment. They are separate from selection and scoring.

4. The [launcher](frozen/run.sh) verifies the application revision, dependency lockfile and model. On first use it downloads and verifies the [Debian Stockfish 17-1 package](https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_17-1_amd64.deb) and extracts it privately. Alternatively, set OCC_ENGINE to the absolute path of the same verified executable. The engine reports Stockfish 17.1.

```sh
bash "$WORK/kit/run.sh" --workers 4 --out "$WORK/results"
packet="$WORK/results/clocked-1-of-1.json.gz"
python3 -B "$WORK/kit/report.py" "$packet" > "$WORK/evidence.json"
python3 -B cells.py "$WORK/kit" "$packet" > "$WORK/cells.csv"
cmp evidence.json "$WORK/evidence.json"
cmp cells.csv "$WORK/cells.csv"
```

Use the same command and output directory to resume. For two machines, use separate output directories with `--part 1/2` and `--part 2/2`. Pass both complete packet paths to the report and cell exporter. Both readers check the run stamp and reject missing or duplicate assignments. A change of Node version can change the version field or compressed bytes. Inspect any discrepancy in computed values before comparing runs. Do not replace games or alter thresholds to resolve a mismatch.

The original packet was checked against its digest, processed with the frozen reporter, and processed again using public reconstruction of the private inputs from the archived frames. The reports and exported cell totals agreed byte for byte. That verification reused the recorded search packet. An independent engine rerun is a separate operation.
