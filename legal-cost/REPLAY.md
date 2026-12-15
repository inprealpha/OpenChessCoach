# Reproduce the legal example comparison

Run from this chapter. With Python 3.12 and the standard library alone the following commands check all three blocks at both budgets, thresholds, the blind totals and the replay controls. Keep assertions on.

~~~sh
python3 -B check.py
python3 -B steps.py
python3 -B independent.py scores.json december.json
python3 -B panel.py
~~~

With a built OpenChessCoach checkout using the same grader, run `python3 -B check.py "$PROJECT"`. That also runs [score.mjs](score.mjs) four times and checks the independent calculations against the app grader. This prints the full split for one example sample.

~~~sh
node score.mjs "$PROJECT" december.json december-14.json | python3 -m json.tool
~~~

## Files

- [scores.json](scores.json) covers both January blocks. [december.json](december.json) covers the later block. The audit and blocks include account, window, call and search counts. Each row consists of a block number, capture flags for the qualifying moves in original order, recorded reply index (−1 king, −2 missing), cheap index, Maia index, mate-in-one indices and the arrays at 2,048, 16,384 and 65,536 nodes. In each array all qualifying moves come first, followed by king moves. Scores are from the defender’s perspective. Integers are centipawns. M strings are signed mate distances. Positive means the defender gives mate.
- The four companion files for [January 10](scores-10.json), [January 14](scores-14.json), [December 10](december-10.json) and [December 14](december-14.json) store triples. Each gives the row number in the parent file, rank in the Review list and index among qualifying moves. Indices start at zero. A pair of −1 values means fall back to the original example. The files omit game and player identifiers, move histories and positions. They do not prevent linkage by someone with the public archives and the same tools.
- [cards.md](cards.md) contains 24 public diagrams without account identifiers. [votes.tsv](votes.tsv) contains the three readers’ two votes per diagram. Letters in the header identify separate runs. [panel.json](panel.json) links each card to the first legal answer A or B and the score record. The two columns marked ease and show follow the [reader instructions](WORKSHEET.md). The key is separate for anyone wanting to try the exercise first. These are fixed model ratings, not reproducible human responses.
- [steps.py](steps.py) reconstructs the first control and other available answers at the diagram after help or a miss. It separately checks the original design, the intermediate change to the sentence, and the final display rule. [experience.mjs](experience.mjs) can check the shipped routines with the recomputed candidate arrays in memory. This is separate from the browser tests.

## Rebuild from public games

We used Linux, Node 24.22.3, npm dependencies locked by the repo, zstd and Python 3.12.14 with `chess==1.11.2`. The Lichess [rated standard archives](https://database.lichess.org/) are CC0. The [Maia-3 ONNX conversion](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx) and [Stockfish](https://stockfishchess.org/) are external inputs. See [the project notices](https://github.com/inprealpha/OpenChessCoach/blob/0526e34a39a4e68767cfde18c24aba2b1a124416/THIRD_PARTY_NOTICES.md). No model weights, engine binaries, private games, provider credentials or user feedback files are included here.

Set `PROJECT` to the [integrated checkout used for this comparison](https://github.com/inprealpha/OpenChessCoach/tree/0526e34a39a4e68767cfde18c24aba2b1a124416) with `npm ci` completed. Its Git history must include [the pre-change code](https://github.com/inprealpha/OpenChessCoach/tree/c492a86edfe775454a7909daddbdea615b5893d3). The extraction pins the old rule to measure what it would have selected. The optional last argument to the candidate generator tests the new rule against these same opportunities.

Use a fresh private scratch directory with room for the archives and temporary game prefixes. Only emit the aggregate scores, indices and worksheet for sharing. The commands below assume Bash. Full searches can take a while.

~~~sh
set -euo pipefail
umask 077
PROJECT=$(cd "$PROJECT" && pwd)
test "$(git -C "$PROJECT" rev-parse HEAD)" = 0526e34a39a4e68767cfde18c24aba2b1a124416
d=$(mktemp -d)
mkdir "$d/base"
git -C "$PROJECT" archive c492a86edfe775454a7909daddbdea615b5893d3 | tar -xf - -C "$d/base"
ln -s "$PROJECT/node_modules" "$d/base/node_modules"
python3 -m venv "$d/venv"
"$d/venv/bin/python" -m pip install chess==1.11.2
py="$d/venv/bin/python"

for month in 01 12; do
  curl -fLsS "https://database.lichess.org/standard/lichess_db_standard_rated_2013-$month.pgn.zst" -o "$d/$month.zst"
done
curl -fLsS https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx -o "$d/maia.onnx"
curl -fLsS https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_17-1_amd64.deb -o "$d/stockfish.deb"
echo "05a3fc698931f7b8c5faf8cdf3e2212e2bb971ce35d468085570d6f025e57ea1  $d/stockfish.deb" | sha256sum -c -
dpkg-deb -x "$d/stockfish.deb" "$d/sf"
sf="$d/sf/usr/games/stockfish"
echo "38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6  $sf" | sha256sum -c -

for key in scores december; do
  tmp="$d/$key"
  mkdir "$tmp"
  args=()
  if [[ $key = december ]]; then args+=("$d/12.zst"); fi
  node --max-old-space-size=3100 extract.mjs "$d/base" "$d/01.zst" "$d/maia.onnx" "$tmp" "${args[@]}"
  "$py" -B search.py "$sf" "$tmp/histories.json" > "$tmp/$key.json"
  cmp "$key.json" "$tmp/$key.json"
  "$py" -B join.py "$sf" "$tmp/histories.json" "$key.json" "$tmp/linked.json"
  for depth in 14 10; do
    node candidates.mjs "$d/base" "$tmp/linked.json" "$depth" "$PROJECT" > "$tmp/$key-$depth.json"
    cmp "$key-$depth.json" "$tmp/$key-$depth.json"
  done
done
"$py" -B worksheet.py "$d/scores/histories.json" > "$d/cards.md"
"$py" -B worksheet.py "$d/scores/histories.json" "$sf" > "$d/panel.json"
cmp cards.md "$d/cards.md"
cmp panel.json "$d/panel.json"
~~~

The archive and model digests, source and selected plan hashes are in [extract.mjs](extract.mjs) and [candidates.mjs](candidates.mjs). Keep original LF endings. [search.py](search.py) checks legal moves and uses fresh hash state for each move at each budget. The sanitized files are sorted by score data. [join.py](join.py) associates histories with the sorted rows locally, using shallow scores and, on collisions, more search. Rows with identical data are interchangeable for grouping. The bundled Review engine instead reuses one analysis per distinct FEN within each monthly run, in linked row order, and uses the app's draw ordering. Exact files can change with engine version, CPU, threading, cache order, Python or ONNX runtime.

To repeat just the candidate and implementation checks using the stored scores, omit the two lines calling `search.py` and comparing its output. Leave the join and both candidate runs intact. Inputs still need the specified native Stockfish binary. To audit the earlier frozen candidate comparison alone, leave off the final `"$PROJECT"` on the candidate command.

## What was checked on the integrated head

On [0526e34](https://github.com/inprealpha/OpenChessCoach/tree/0526e34a39a4e68767cfde18c24aba2b1a124416) both regenerated rankings matched the four published index files byte for byte. For each depth we saw these counts. The two entry points use the same chess code. These checks are repeated executions on the same boards.

| 2013 sample | Boards | Have reply | Legal moves | Non-king | Attempt checks | Help or none checks |
|---|---:|---:|---:|---:|---:|---:|
| January | 723 | 715 | 3,584 | 2,459 | 7,168 | 2,892 |
| December | 378 | 369 | 1,858 | 1,251 | 3,716 | 1,512 |
| Total per depth | 1,101 | 1,084 | 5,442 | 3,710 | 10,884 | 4,404 |

The implementation check reattaches the recorded first reply if any, compares the first eligible saved return with the direct decision, checks that each attempt has a replay heading and an explanation, tests both “Show me” and “No such move”, and verifies that it leaves the input intact. It checks that text is present, and that the first view after a correct move agrees with selecting that move from the replay. These checks do not judge the writing. It does not reconstruct a second game move. The [two variations in the running application](../TRY.md) cover that continuation, touch, keyboard and persistence. A fully graded Review is required. An unusual imported game can run past a fifty-move claim. In a synthetic history beginning at 99 halfmoves the upstream grader returned a partial Review, so the app withheld practice even though the standalone matcher could see a later check. Treat archive results as opportunities in complete histories.
