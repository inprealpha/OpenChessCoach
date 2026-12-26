# Does the app work for players rated 400 to 800?

A one-off measurement, 23 December 2026, before adding the opponents of 400 and 600 (#327). Our opponents began at 800 on Lichess's scale, and so did nearly everything measured before. Scripts and results are kept outside the repository, with the project's evidence (`players-400-to-800`, `chesscom-under-400`). The bars were written down before looking.

## Short answer

- **It is about a third of the players on chess.com, and few on Lichess.** With those under 400 it is three in four. The same number means different strengths on the two sites.
- **The easiest opponent was too strong for them.** Opponents of 400 and 600 were added.
- **One number the app told them was wrong.** "Players of your strength" leave something to be taken 5 to 6 times in 40 moves at 400 to 600. The app said 3.3. Corrected, at every rating.
- **chess.com ratings under 400 were read wrongly, and now aren't.** Rapid was read about 130 too low and blitz about 100 too high. From 400 to 800 rapid and 400 to 500 blitz the conversion is still a guess.
- **What the app says about their mistakes holds up as well as it does at 1200.** The Review was not changed.

## Who is rated 400 to 800?

| | Active players | 400 to 799 | Under 400 | Middle player |
| --- | --- | --- | --- | --- |
| chess.com rapid | 464 | 39% | 35% | 524 |
| chess.com blitz | 278 | 30% | 43% | 470 |
| Lichess rapid | 161,483 | 5.4% | none (400 is the floor) | 1422 |
| Lichess blitz | 256,461 | 2.2% | none | 1529 |

chess.com: players drawn at random from the site's own lists of 15 countries, who played in the last 90 days and whose rating has settled. The United States list couldn't be read, and each list holds 10,000 names from the start of the alphabet. Lichess: everyone in the first 1.7 million rated games of November 2026, bullet left out.

## What does a chess.com rating mean here?

The app needs every rating on Lichess's blitz scale, because Maia-3 learned that one. Two readings, from 750 players:

1. **At which rating does Maia-3 find their moves likeliest?** One move a game. On Lichess players of a known rating the method gives 558 for 458, 677 for 658, 830 for 749 and 1217 for 1206.
2. **What do the same people have in both pools?** 206 players with both settled: rapid is 140 to 180 above blitz between 300 and 900. The table in use took about 300 for granted at 500.

| chess.com | The app said | Likeliest for Maia-3 (95% range) |
| --- | --- | --- |
| Rapid 151 | 426 | 585 (503 to 651) |
| Rapid 292 | 567 | 665 (608 to 765) |
| Rapid 496 | 771 | 974 (872 to 1073) |
| Rapid 692 | 967 | 1137 (1027 to 1295) |
| Rapid 902 | 1155 | 1379 (1245 to 1600) |
| Blitz 151 | 741 | 671 (619 to 750) |
| Blitz 293 | 883 | 782 (693 to 863) |
| Blitz 494 | 1078 | 1061 (952 to 1186) |
| Blitz 706 | 1229 | 1180 (1076 to 1278) |

Rapid looked about 200 too low, so new rows averaging both readings were written down, and then tried on 425 players nobody had looked at (2,381 moves). The bar: the moves of rapid players from 300 to 1000 must be likelier with the new rows than with the old, with the 95% range above zero. What the new rows gained, in log-likelihood a move:

| chess.com | Moves | New rows minus old (95% range, by player) |
| --- | --- | --- |
| **Rapid 300 to 1000 (the bar)** | 1,123 | **+0.005 (−0.007 to +0.016)** |
| Rapid under 300 | 353 | +0.070 (+0.040 to +0.100) |
| Blitz 300 to 1000 | 548 | −0.002 (−0.007 to +0.003) |

The bar was missed, so nothing was changed that day. Under 300 the new rows were clearly better, but that was not the question asked beforehand.

### Under 400, asked again (24 December 2026)

The rows come from the players above: rapid 150 → 580, 300 → 660, 400 → 675, and blitz 150 → 640, 300 → 770. Two fresh samples from 32 other countries tried them. The first (496 people, 3,472 moves) spoke for the rapid rows, but only just among the people drawn at random, and showed that blitz was off too. So a second sample (377 people, all drawn at random, 2,479 moves) judged both, once. The bar for each pool: the players' real moves are likelier than with the old conversion, with the 95% range above zero.

| chess.com, second sample | Moves | New minus old (95% range, by player) | The app said | Likeliest for Maia-3 | It says now |
| --- | --- | --- | --- | --- | --- |
| **Rapid 100 to 299** | 876 | **+0.062 (0.041 to 0.082)** | 475 | 619 | 603 |
| Rapid 300 to 399 | 391 | +0.013 (0.004 to 0.021) | 627 | 785 | 668 |
| **Blitz 100 to 399** | 721 | **+0.015 (0.002 to 0.028)** | 829 | 729 | 726 |

Both bars were met, so the rows went in. Two checks that don't use those likelihoods agree:

- **Mistakes.** Winning chances given up a move, real players against Maia-3 at the converted level: rapid under 300 gives up 0.153, Maia-3 0.183 before and 0.150 now. Blitz under 400 gives up 0.159, Maia-3 0.132 before and 0.147 now.
- **The same people in both pools.** For players under 400 in rapid with both ratings settled, the two pools led to levels 274 apart, and now 62.

The blitz gain comes from players under 200. From 200 to 399 neither conversion is better.

37% of active rapid players are under 400. The first opponent offered to most of them is now the 600, where it was anything from 400 to 1000. The 400 can still be chosen.

## Does Maia-3 play like them?

As in `human-opponent.md`: one move a game, move 5 or later, 30 seconds or more on the clock, every legal move scored by Stockfish 16 at depth 10. The number is the winning chances given up a move, from 0 to 2.

| Lichess rating | 400 to 499 | 500 to 599 | 600 to 699 | 700 to 799 | 1100 to 1299 |
| --- | --- | --- | --- | --- | --- |
| Moves | 437 | 587 | 586 | 588 | 593 |
| **Real players** | **0.177** | **0.153** | **0.147** | **0.117** | **0.105** |
| Maia-3 as it comes | 0.197 | 0.163 | 0.158 | 0.135 | 0.101 |
| Maia-3's likeliest move | 0.107 | 0.093 | 0.094 | 0.082 | 0.055 |
| Real moves that give up 0.3 or more | 16.9% | 14.3% | 14.5% | 11.1% | 10.1% |
| Maia-3's | 19.7% | 16.5% | 16.4% | 14.0% | 9.5% |

The 95% range on a difference is about ±0.02. Maia-3 is slightly too loose below 800, by a tenth. That is close enough to play as it comes.

## The opponents

What a player scores against an opponent of 800. Real: Lichess games against someone rated 750 to 849. Simulated: Maia-3 against Maia-3, 64 to 66 games each.

| Player | 400 | 500 | 600 | 700 | 800 |
| --- | --- | --- | --- | --- | --- |
| Real | 19% | 24% | 33% | 43% | 52% |
| Simulated | 11% (±5) | 16% (±7) | 22% (±9) | 39% (±11) | |

The bar was an opponent they score 35 to 65% against. Below about 650 there was none. Of 697 active chess.com players, by the conversion the app had then, 10% are nearest to the 400 and 12% to the 600.

**Without the model**, Stockfish stands in at its weakest (skill 0, depth 4) and plays a random move now and then. How often is set so that a simulated player of that rating scores half:

| Simulated player | Random moves | They score (95% range) | Games |
| --- | --- | --- | --- |
| 400 | 20% | 22% (±11) | 36 |
| 400 | 30% | 32% (±13) | 37 |
| 400 | 34% | 53% (±11) | 54 |
| 400 | 38% | 56% (±7) | 119 |
| 400 | 45% | 63% (±5) | 270 |
| 600 | 9% | 37% (±5) | 251 |
| 600 | 12% | 61% (±15) | 38 |
| 600 | 13% | 47% (±8) | 126 |
| 600 | 18% | 59% (±15) | 38 |

A line through each set crosses one half at 36% (34 to 38) for 400 and 13.5% (12 to 18) for 600. That is the right strength and the wrong mistakes: a third of its moves at 400 are random. Maia-3 plays these ratings whenever it is there.

## What the app says about their mistakes

Whole games graded by the app as Second chances grades them, one side a game, no Coach. Each claim checked by Stockfish 16 at depth 18.

| | Lichess 400 to 799 | chess.com 400 to 799 | Lichess 1100 to 1299 |
| --- | --- | --- | --- |
| Games | 100 | 100 | 80 |
| Mistakes and Blunders a game | 4.8 | 4.1 | 3.4 |
| Shown in the Review | 4.6 | 4.5 | 4.2 |
| Answered by a capture that wins something | 40% | 33% | 22% |
| Shown with no reason why the move fails | 18% | 27% | 32% |
| Shown with no reason, a wrong one, or beyond both players | 23% (19 to 27) | 31% (26 to 36) | 37% (30 to 44) |

"Beyond both" is a mistake whose punishment the opponent finds less than 1 time in 10, and whose better move even players 300 points stronger find less than 1 time in 10. It is 1 to 2% everywhere.

The bar, more than 1 in 5, is passed in every column, most of all where the app had been tested before. Weaker players' mistakes are plainer, so the app explains more of them. The missing reasons are a known gap and not one of this level, so the Review stays as it is.

**Second chances last.** A game gives 3.3 to 3.5 new positions within reach at this level (2.9 at 1200), and about one that half the players find. Ten games are 10 to 11 days of practice, fifty are seven weeks.

## "Players of your strength"

Play questions compare a Player with what is typical at their rating. Those numbers were fitted from 1000 to 2200, and below 1000 the app used the ones for 1000. Here 1,630 games of November 2026 were looked through by the app itself (depth 10, both sides), and every number compared with what the app would say. The bar for a change: off by more than a fifth, with the 95% range on one side, in two neighbouring bands or more.

Mistakes that leave something to be taken, in every 40 moves:

| Lichess rating | Measured (95% range) | The app said | It says now |
| --- | --- | --- | --- |
| 400 to 499 | 5.8 (5.2 to 6.3) | 3.3 | 6.2 |
| 500 to 599 | 5.4 (4.8 to 5.9) | 3.3 | 5.2 |
| 600 to 699 | 4.5 (4.1 to 5.0) | 3.3 | 4.4 |
| 700 to 799 | 3.6 (3.2 to 4.0) | 3.3 | 3.7 |
| 800 to 999 | 2.9 (2.5 to 3.2) | 3.3 | 2.8 |
| 1000 to 1199 | 2.1 (1.9 to 2.2) | 2.7 | 2.2 |
| 1200 to 1399 | 1.8 (1.6 to 2.0) | 2.1 | 1.8 |
| 1400 to 1599 | 1.5 (1.3 to 1.7) | 1.5 | 1.5 |
| 1600 to 1799 | 1.2 (1.1 to 1.4) | 1.1 | 1.2 |
| 1800 to 1999 | 1.1 (0.9 to 1.2) | 0.8 | 1.0 |
| 2000 to 2199 | 0.9 (0.7 to 1.0) | 0.6 | 0.8 |

The new line bends at 1000. Fitted on half of the games and scored on the other half, it beat the old one in 100 of 100 splits, below 1000 and above.

**Everything else holds down to 400**: mistakes in the first 10 moves, in endgames, while worse and after the opponent's mistake, and points from won games (65 to 73% measured, 70% said). A few single bands were off, never two side by side, so nothing else was changed. The numbers for endgames are rough: few games of weak players get there.

The app also called this "what changes most as players get better". It isn't: from 500 to 1800 it falls to a fifth, while mistakes in the first 10 moves fall to an eighth. The sentence was corrected.

## Limits

- No person has played the new opponents for this measurement.
- Whether a Player likes or learns more from an opponent of their own strength was not measured.
- What the Coach says to a player of this level was not measured.
- Few people play at 400 on Lichess, and many of them are new accounts on their way to a rating.
- The chess.com samples lean towards names early in the alphabet and have no Americans.

## Measure again

When Maia-3 changes, or once ChessGoals' comparison covers blitz under 500 and rapid under 815. The typical numbers: when `play-questions.md` says. A sample of chess.com players and their games takes about 15 minutes through the site's public interface, one request at a time.
