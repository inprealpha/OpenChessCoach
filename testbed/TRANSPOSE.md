# One board, four move orders

This example was noticed while auditing February 2013 replies to natural opening inaccuracies. The candidate and the first three routes were selected **after** seeing those games. The fourth route completes the four combinations after 1.e4 e5 in which White plays Bc4 and Nf3 and Black plays Bc5 and Nf6. These are descriptive counts.

## Exact replication

1. Use the [February 2013 Lichess standard rated PGN](https://database.lichess.org/standard/lichess_db_standard_rated_2013-02.pgn.zst), SHA-256 `c136acdf343293c45252906fee91e3b561fb26a936979f52dbe04bb649a2fd86`. Keep blitz and classical, standard initial position, numeric ratings, a recorded result and at least seven half-moves.
2. Match the first six SAN tokens to a row below. Count White’s seventh token `Nxe5`, equivalent to UCI `f3e5`. Keep every occurrence regardless of its outcome. For a second count, sort by UTC start time and keep each White account's earliest occurrence across the four routes.
3. Run the command below from this appendix with the local public archive and the `chess` and `zstandard` Python packages. The script verifies all four boards and the candidate move.

```sh
python3 replay/history.py feb.pgn.zst --output history.json
```

The exact position including castling rights, clock and side to move is

```text
rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4
```

| First six SAN tokens | Nxe5 in all games | Nxe5 on first occurrence | Maia P(Nxe5) |
|---|---:|---:|---:|
| e4 e5 Nf3 Bc5 Bc4 Nf6 | 5 / 35 | 5 / 27 | 14.15% |
| e4 e5 Bc4 Nf6 Nf3 Bc5 | 15 / 26 | 9 / 16 | 41.45% |
| e4 e5 Nf3 Nf6 Bc4 Bc5 | 10 / 24 | 7 / 18 | 20.43% |
| e4 e5 Bc4 Bc5 Nf3 Nf6 | 10 / 16 | 4 / 9 | 32.61% |

The full sample contains 101 games from 70 White accounts. Only 12 White accounts reached the position through multiple orders. The first route has 10 Black accounts across 35 games, while the second has 26 across 26 games. Maia receives identical 1,600 ratings in all four cases and sees the corresponding history.

With only the final board supplied, the same model gave 23.99% for Nxe5. In that diagnostic, the normal short-history padding repeats the final board. The model was held fixed. A fresh 500,000-node Stockfish 17.1 search with five variations scored Nxe5 at +1.41 and castling at +0.29. A four-candidate search at 250,000 nodes gave +1.52 and +0.27 respectively. [Model outputs and checks](evidence/history_model.json) can be regenerated with the full replay.

The original outcome audit stopped at the first eligible decision in each game. That rule admitted the first three routes at Black's third move but selected an earlier decision on the fourth route. This table removes the engine-based selection and includes all four.

## What can be tested next

A different opening choice can identify a different population. These data cannot show that changing the move order caused the same person to notice the pawn. A cleaner archive check would freeze the routes and candidate, use another month, account for both players' ratings, time control and repeated accounts on both sides, and report within-account comparisons separately. The fourth row also cautions against attributing everything to Black's last move.

For a direct experiment, randomly assign one route per learner and play the moves on screen before letting White choose freely. Hide the move list, clocks and hints at the decision. Record the first choice and a continuation. Showing the same learner the same board again immediately would introduce recognition. The routes are test stimuli. They do not imply that either side should aim for this line.

[Aggregate route counts](evidence/history.json) · [Full reproduction instructions](REPLAY.md)
