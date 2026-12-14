# Optional rebuild from the public source

[Methods](../METHODS.md) · [Chapter](../README.md)

The fast path is `python3 -B score.py --check` in the parent directory. This longer route recreates the evaluations, selections and aggregate ledger from public inputs. Run it in a clean work directory on a machine with a few gigabytes free. Allow several CPU-hours or longer. Scripts performing searches can resume after a completed record. If interrupted mid-record, truncate the incomplete final line in that local output before resuming.

## Pinned inputs

| Input | Version and location |
| --- | --- |
| Public Lichess sample | [games.csv](https://github.com/gevorgmarg1/chess-game-dataset-lichess/blob/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212/games.csv), original bytes with CRLF line endings |
| OpenChessCoach | [Second look, 9dd2539](https://github.com/inprealpha/OpenChessCoach/tree/9dd253981783a371527e3e69017281ea7dc81260), Node 24.22.3, dependencies installed with npm ci |
| Maia-3 | [Pinned 5M ONNX asset](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx), one inference thread, no remote forecasts |
| Stockfish 18 Lite | The application's pinned npm package, single-threaded WebAssembly |
| Stockfish 17.1 | Native Linux x86-64 binary from [Debian stockfish 17-1](https://snapshot.debian.org/package/stockfish/17-1/), reports 17.1 at startup |
| Python | 3.12.14 with the `chess==1.11.2` package for native evaluations |

The original D10 review and Maia pipeline used [992c048](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946). The generator, grader, engine adapter and model implementation relevant here are unchanged on the pinned Second look branch. See the [software and model notices](https://github.com/inprealpha/OpenChessCoach/blob/9dd253981783a371527e3e69017281ea7dc81260/THIRD_PARTY_NOTICES.md). No engines, model weights, application code or source games are bundled here.

The SHA-256 digests below identify the inputs used for this audit.

```text
e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129  games.csv
738c220e208f12d3ec1b65b85ed6f03235d317d508b34cbd58603a6f9591d2f8  package-lock.json
10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9  maia3-5m.onnx
05a3fc698931f7b8c5faf8cdf3e2212e2bb971ce35d468085570d6f025e57ea1  stockfish_17-1_amd64.deb
38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6  usr/games/stockfish
```

## Commands

Run from this directory with a local checkout, a separate scratch directory, and paths to the three downloaded inputs. No script signs into any account. The rebuild reads the mirror's identifiers only during sample construction. Keep the intermediate public game records local. Only the aggregate ledger is intended for publication.

```sh
REPO=/path/to/OpenChessCoach
WORK=/path/to/empty/scratch
CSV=/path/to/games.csv
MAIA=/path/to/maia3-5m.onnx
STOCKFISH=/path/to/usr/games/stockfish

git -C "$REPO" rev-parse HEAD
(cd "$REPO" && npm ci)
python3 -m venv "$WORK/venv"
. "$WORK/venv/bin/activate"
python3 -m pip install chess==1.11.2

python3 -B cohort.py "$CSV" "$WORK"
node reviews.mjs "$REPO" "$MAIA" "$WORK"
python3 -B requests.py "$WORK"

node picker.mjs "$REPO" "$MAIA" "$WORK/fresh-grades.jsonl" "$WORK/picks10.jsonl"
node exposure.mjs "$REPO" "$WORK"
node probe.mjs "$REPO" "$MAIA" "$WORK"
node depth.mjs "$REPO" "$WORK"
node reselect.mjs "$REPO" "$WORK/fresh-grades.jsonl" "$WORK/reselected.jsonl" "$WORK/real-14.jsonl"
node picker.mjs "$REPO" "$MAIA" "$WORK/fresh-grades.jsonl" "$WORK/picks14.jsonl" "$WORK/reselected.jsonl"
node controls.mjs "$REPO" "$MAIA" "$WORK"
node depth.mjs "$REPO" "$WORK" direct

for study in repeat fixed horizon extras
do
    python3 -B native.py "$WORK" "$STOCKFISH" "$study" || exit 1
done

python3 -B assemble.py "$WORK" "$WORK/evidence.json"
python3 -B ../score.py --evidence "$WORK/evidence.json" > "$WORK/TABLES.md"
python3 -B ../score.py --evidence "$WORK/evidence.json" --figure > "$WORK/comparison.svg"
cmp "$WORK/evidence.json" ../evidence.json
diff -u ../TABLES.md "$WORK/TABLES.md"
diff -u ../comparison.svg "$WORK/comparison.svg"
```

The [review generator](reviews.mjs) accepts a final argument of `1` for a one-game smoke test per cohort. Run it again without that limit before continuing. The native checker accepts `--verify --limit 5` after a completed study to evaluate the first five records again. Rebuilding with another CPU, engine binary, JavaScript runtime or network can change close rankings. Inspect any diff before combining runs.

## What each stage checks

- [Sample construction](cohort.py) verifies the CSV digest, account exclusions and cohort sizes. [Selection](selection.py) independently recomputes candidate grades, the pre-move scores and deterministic tiebreaks.
- [Backend replay](picker.mjs) compares direct branch behavior with the independent selections. The [schedule test](exposure.mjs) runs scripted decisions against a temporary in-memory SQLite database and a controlled clock.
- [Requests](requests.py) fixes the ten-rule union and separate horizon sample. [Depth checks](depth.mjs) rescore the fixed turns, compare the root and reply, and target D18. [Reselection](reselect.mjs) rebuilds every D14 root passing the rules that require no engine. [Controls](controls.mjs) reruns the comparison rules and checks both production choices. A second pass of the depth script scores those new selections and checks their conflicts. [Probe](probe.mjs) tries verifying an omitted Maia candidate on the current leader.
- [Native evaluation](native.py) runs on the 3,384 held-out repeat-player decisions, the 1,315 fixed game-turns, the 414 horizon checks and additional choices needed for exploratory comparisons. The first two and the extras use 180,000 nodes. The horizon sample uses 300,000.
- [Repeat-player ranks](repeat.py), [unlisted-move weights](omissions.py), [additional-cohort totals](single.py) and [search sensitivity](stability.py) feed [the aggregate writer](assemble.py). [The scorer](../score.py) uses these counts to compute all appendix intervals.

The publication audit reused the original review and search caches. It matched the regenerated samples, both first-game D10 review and forecast smoke tests, five fresh native searches per original study, all ten selection lists, all fixed D14 grades and the D10 horizon sample. It ran the additional selectors and scheduling checks separately. This is an independent scoring audit of the same data.
