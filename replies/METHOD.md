# How the comparisons were checked

The [public Lichess mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212) supplied rated games with an estimated 8 to under 25 minutes per side, counting 40 increments. The primary 256 games had no shared players. There were 64 selected sides in each pregame rating band below 1200, 1200–1499, 1500–1799 and 1800 or above. The repeat sample had 48 selected players and 12 games each. These are convenience samples. Several positions can come from one game.

For each side, use the app’s review selection of up to five errors costing the most on its evaluation scale, excluding positions it considered decided. At each such moment, test the engine’s unplayed top recommendation. Stockfish 18 lite ran at depth 10, one thread, five lines, with search memory reset. The next move on its saved line is reply A. Search again after the recommendation and call the new first reply B. Check for terminal positions, including repetition from available game history.

**When A differs from B**, replay the saved follow-up S with the same origin, destination and promotion. Track the mover, captured piece and its origin, capture square, castling, en passant, check and terminal status. In six cases the same notation hid a change in the piece captured. Grade S separately on each board. The grade uses the local five candidates or a search after S if missing. There were 20 such extra searches on A and 154 on B. Of 441 pairs, 81 had the same first choice on these two searches and 285 shared at least one coordinate move rated Best or Good.

**When A equals B**, scan the available replies in rank order. Require a saved S and a different reply the fresh search graded Best or Good. The direct move answer includes at most two replies. A question about the resulting position includes at most three candidates. These caps include A. Select the first alternative producing the rule difference described in the chapter. The comparison adds no engine work to an existing answer. A verdict on the quality of S can cost extra. Replacing S with the new line's own follow-up would change the headline counts from 114 and 137 to 111 and 131.

Count a change from mate to ordinary check. After **26.Qxf4+ Kh5 27.Qh4#** Black has no moves. After **26...g5 27.Qh4+** Black can play **Kg6**, **Qh5** or **gxh4**. Checking only whether the king is in check misses this [example](examples.py) under both caps.

## Cross-check

For all 441 disagreements and the 137 additional comparisons, Stockfish 17.1 ran single-line searches at 120,000 nodes per position, one thread, with 16 MB of hash cleared between boards. A top move or checkmate passes. For another move, reverse the score on the board after it and require a loss under five percentage points on the app’s score scale. A loss of ten points is serious, as is a 300-centipawn drop unless the move still forces mate. These are search estimates.

- Both replies passed in 342 of 441 cases. Among the 253 with unchanged move details and an acceptable S on A, repeating S on B passed 179 times, scored an Inaccuracy 20 times and was serious 54 times. Applying a 50-centipawn allowance instead, while retaining mating moves, gave 133 passes in 207 eligible pairs.
- Of the 215 moves the app accepted on both boards, the separate check accepted 189 on both and rated three serious on at least one. Of the 78 serious switches, 74 remained serious and one passed.
- Could the coach find a common move? Among 342 acceptable pairs, the two quoted lines gave the same follow-up with unchanged target and check in 73. The reference accepted 69 on both boards. Looking for a shared move in the two local depth-10 lists yielded 238 proposals, of which 209 passed. Selection minimized the larger score loss, then rank sum, then coordinate order. Testing one proposal leaves open whether another would work.
- With the top reply unchanged, the reference accepted both replies and S on its own branch in 98 of 114 two-reply comparisons and 115 of 137 three-reply comparisons. In the knight example it rated **15.Nxd5** an Inaccuracy. At 1,048,576 nodes White scored −5.80 after that move against −4.37 before it.

## No legal move in common

Three of the 441 pairs had no common legal move. For example, after **7...Nf6 8.Nxf6+** Black can play only **Ke7**, **Qxf6** or **gxf6**. After **8.b4**, none of Black's 33 legal moves matches any of those three. Black's knight still occupies f6 and White's knight on d5 still guards e7.

```
rnbqkb1r/pp3pp1/3p3p/2pNp3/2B1n3/3P1N1P/PPP2PP1/R1BQK2R b KQkq - 0 7
```

## When both lines suggest the same move

```
6k1/1pp3pp/p3R3/8/r1PP4/8/7P/5R1K b - - 0 26
```

After **26...g5 27.Re8+**, **27...Kg7** is Black’s only legal move. After **27.Re5**, both the original depth-10 reply search and a separate grade on Black’s board supported **27...Kg7**. Yet White can force mate within five moves.

1. **28.Rxg5+ Kh8 29.Rf8#** ends it immediately.
2. After **28...Kh6 29.h4!**, White’s pawn protects the rook on g5. Ten of Black’s eleven legal replies allow **30.Rf6#**.
3. **29...Ra1** pins the rook on f1 to the white king. White plays **30.Rxa1**, then **Rf1** and **Rf6#** against every remaining defense.

The [rules proof](mate.py) checks all 33 endings. Depths 14 and 16 downgraded the king move and showed mate in eight. The proof establishes a shorter upper bound. Black was already far behind, and the comparison says nothing about a possible draw after another move.

## Other samples

The middle three grade columns below count only moves with unchanged move details and a Best or Good grade on their original branch. The last column counts extra questions when the first reply stayed the same, with two or three candidates available.

| Sample | Reply changed | Still Best or Good | Inaccuracy | Mistake or Blunder | Extra questions |
|---|---:|---:|---:|---:|---:|
| Primary, depth 10 | 441/1,009 | 215 | 29 | 78 | 114 or 137 |
| Repeat, depth 10 | 943/2,174 | 431 | 84 | 150 | 210 or 251 |
| Overlap, depth 14 | 89/282 | 42 | 3 | 15 | 28 or 30 |

The depth-14 check used the 310 primary moments with existing deeper starting searches. Of those, 282 across 179 games still met the grade and undecided-position filters. They had 121 changed replies at depth 10. The three-candidate rule added 33 questions at depth 10 and 30 at depth 14. Only nine positions qualified both times and only five retained the same moves. Preserve the line the player saw. This selected subset cannot estimate full-game coverage at depth 14.

**What if only the grade changes?** Keep both replies and the saved move fixed on the 338 depth-10 comparisons with unchanged move details. At depth 14, 321 passed on the original board. Their other-board grades were 213 Best or Good, 30 Inaccuracy and 78 Mistake or Blunder. Across all 338 other boards, 223 passed at each depth. That identical total conceals 16 changes in each direction. The pass decision agreed with the separate reference on 300 boards at depth 10 and 310 at depth 14.

## Replay

Use Python 3.10 or later with the `chess` 1.11.2 package. Run `python examples.py` and `python mate.py` for legal checks and `python audit.py` for counts from [positions.csv](positions.csv) and [controls.csv](controls.csv). The scripts explain the fields and optional local Stockfish check. Rows omit game and player identifiers, so distinct game counts cannot be recovered. All continuations are hypothetical.
