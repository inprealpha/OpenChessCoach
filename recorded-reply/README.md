# Which capture did they play?

[Try the four games](../TRY.md) · [Release choices](../CHOICES.md) · [All experiments](../INDEX.md)

Consider this extra test game, imported in the desktop app as White.

```pgn
[Event "Which pawn?"]
[White "White"]
[Black "Black"]
[Result "1/2-1/2"]

1. e4 e5 2. Bc4 Nc6 3. Nf3 Bc5 4. c3 Nf6 5. d4 Nxe4 6. dxc5 Nxc5 1/2-1/2
```

Pause after **5.d4**. Could White take back immediately? The answer turns on the next half-move.

- In this game **5…Nxe4** takes the e-pawn. White cannot capture the knight on e4. In Review, open **Test my reasoning** and choose the recapture question. Try **No such move**.
- After **5…exd4** the pawn has taken on d4. **6.Qxd4** is a legal answer. This is an interesting alternative, and it used to appear in the direct question without warning. A Why suggestion can still bring it up as **Another line**.

The [short-phone view](../versions/short-phones.md) shows how the game and a variation are distinguished. This constructed example was used to test the app. It is separate from the 400 archived positions below.

## What the experiment measures

We tested the production functions behind **Test my reasoning** at a reviewed move with no Why suggestion. For the claim “I could take back at once”, the old version used the first ranked reply. The fix uses the reply on the scoresheet. Both versions judged legal answers correctly on the board they selected. This stress test measures whether they selected the right board. It cannot estimate player exposure or learning.

## Results

**The fix selected all 261 eligible recorded captures and no others at either depth.** At depth 10 the total number of questions stayed the same even though 45 disappeared, 45 appeared and 48 switched to another capture.

| Group | Depth | Played / shown before | Played / shown after | Switched | Removed | Added | Yes/no flips |
|---|---:|---:|---:|---:|---:|---:|---:|
| All 400 | 10 | 168/261 | 261/261 | 48 | 45 | 45 | 16 |
| All 400 | 14 | 166/254 | 261/261 | 43 | 45 | 52 | 13 |
| Stress 380 | 10 | 167/259 | 260/260 | 48 | 44 | 45 | 16 |
| Stress 380 | 14 | 165/252 | 260/260 | 43 | 44 | 52 | 13 |
| Fallback 20 | Either | 1/2 | 1/1 | 0 | 1 | 0 | 0 |

Among switches, 17 accepted move sets changed at depth 10, including 13 no-to-yes and three yes-to-no reversals. At depth 14 all 13 changes were reversals, nine no-to-yes and four yes-to-no. At each depth, 44 removed questions had a recorded non-capture and one a king capture. All 93 unplayed captures from the old prompts at depth 10 and all 88 at depth 14 remained available as explicitly named alternatives.

The first ranked move changed across depths in 97 positions. The old version asked about an unplayed capture at both depths in 73 positions, using the same alternative in 69. Eleven positions had opposite answers between versions at both depths, ten with the same alternative. Five more flipped only at depth 10 and two only at depth 14.

## Position selection

Take the first 400 standard-start games in archive order from the January 2013 Lichess rated standard PGN (CC0). After each half-move with a recorded next move, treat the side that just played as the reviewer. Exclude terminal positions, third or later occurrences, and positions at 100 or more half-moves without a capture or pawn move. Require a legal capture by a non-king that leaves a live position. A capture without any legal recapture qualifies.

For each game, prefer positions where one available capture allows immediate recapture and another does not. All eligible positions are candidates if the game has no such choice. Choose one by lowest SHA-256 of the UTF-8 string `reply-scope-v1/{game}/{ply}` with one-based decimal integers and no newline, breaking ties by earlier ply. This uses neither the engine nor a preference for the played reply, which may be quiet. All 400 games qualified. Opposite answers are possible by design in the 380 stress cases and impossible in the 20 fallback cases.

## Replay

Download the [January 2013 archive](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst) from the [Lichess database](https://database.lichess.org/). Use an OpenChessCoach clone with the integrated revision below available. Set `repo` to its root and `archive` to the compressed file. Run from this study directory.

```sh
(cd "$repo" && npm ci)
python3 -m venv /tmp/occ-reply-venv
. /tmp/occ-reply-venv/bin/activate
python3 -m pip install 'chess==1.11.2'
bash replay.sh "$repo" "$archive"
```

The command compares all three JSON files. Supply a new directory path as a third argument to write fresh aggregates instead. Use Linux Bash with writable /dev/shm, Git, tar, sha256sum, zstd, Python 3.12 with chess 1.11.2 importable, and Node 24 with the repository’s lockfile dependencies available (chessops 0.15.1 and Stockfish 18.0.8). Archive and panel SHA-256 hashes are pinned. Only aggregate counts, versions and checksums persist.

The repository must contain both `0526e34a39a4e68767cfde18c24aba2b1a124416` and `25fbefac5865d44adf2f34b0ed95613eb7a1236c`. The script extracts each snapshot to RAM and loads its production `questionsFor` and `assess` from `packages/web/src/reasoning/positions.ts`. Shared grading, chess, engine and lockfile sources match. This tests the production functions directly.

Run the app’s Node Stockfish 18 Lite in separate processes at depth 10 (verify) and depth 14, one thread, MultiPV 5. Each search starts fresh and uses archive order. `gradeFromAnalyses` applies the game history to the candidate order. Passing a listed move for grading avoids an unnecessary search after the reply. Both versions receive the same scoresheet moves and ranked replies. This simulates the relevant Review fields. Live desktop rankings can differ.

Python chess independently checks eligibility, resulting positions and all legal recaptures. For every prompt the replay verifies source move and position, recorded continuation, accepted move set, “No such move” and every legal response. It also verifies that clearing candidates preserves the fixed direct result and explicitly naming an alternative in Why still selects and marks that capture.

In each summary, rows of `transition` are old outcomes and columns are new. “Absent” means this recapture prompt was unavailable. “No” means the prompt was present with no legal recapture. Accepted move sets use UCI coordinates. Response counts include both versions. In `overlap.json`, `both` counts the same selected positions at both depths, even when the first ranked moves differ. `offGame` includes both substituted captures and removed prompts. The `same…Capture` fields additionally require the same ranked move.
