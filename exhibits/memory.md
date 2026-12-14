# 3 · Where history earns its keep

[Contents](README.md) · [Sources and methods](methods.md)

**Remember an earlier opening choice when it can make the next question more relevant.** Check the chess again before recommending it. The tests below ask whether memory predicts the next move and whether it helps find a useful exercise. No player received instruction in these archives.

## Repeated boards and fresh decisions

A historical replay used 1,200 active Lichess accounts, 12–24 same-color games in May 2015 per account and eight in June. It sampled each player's fourth, eighth and fourteenth moves. The first importer skipped some annotated moves. A second run accepted trailing annotations such as `?!` and selected the sample again. The groups overlap. This chapter leads with the [corrected analysis](evidence/memory/adjusted.json).

On **1,967 June decisions** with a matching May board, Maia alone predicted the first choice correctly 49.57% of the time, averaging accounts equally. Giving 65% weight to the last matching move raised that to 69.93%. Counting all matching games and adding one Maia forecast as a prior reached 71.02%. This comparison was exploratory.

On **26,332 new boards**, the player-specific rule used counts from that same turn in earlier games. For each legal move, multiply its current Maia probability by `(times played + 1) / (expected plays + 1)`, then normalize. Expected plays sum Maia’s probabilities on the historical boards. A move unavailable on a past board adds zero. This gives a frequent ordinary move less extra weight than its raw count would suggest.

| June decisions | Boards | Maia top choice matched | With personal adjustment | Log loss saved in bits |
|---|---|---|---|---|
| Fourth move | 7,297 | 48.95% | 52.32% | 0.14588 |
| Eighth move | 9,480 | 52.44% | 52.41% | 0.02551 |
| Fourteenth move | 9,555 | 54.14% | 54.11% | −0.00126 |
| All three checkpoints | 26,332 | 52.03% | 52.86% | 0.04587 |

These percentages average accounts equally. The paired 95% interval for the overall top-choice gain was 0.47 to 1.20 percentage points. Log loss credits probability assigned to the recorded move even if another move ranks first. Its paired gain was 0.03873 to 0.05302 bits at the 95% interval. Raw personal counts reached 41.33% top-choice accuracy and a matched stranger's adjustment 51.08%. A mismatched history makes a weak benchmark.

For the cost of a simple lookup, **count each decision equally**. Of 28,740 June decisions, 1,967 matched May, 26,332 were new and 441 repeated within June only. Counting the exact May matches added 451 correct first guesses. The more expensive personal adjustment across all new boards added 216. Simply looking up the last matching move added 426. These counts depend on three opening and early middlegame checkpoints.

## Did better forecasts find better exercises?

Each rule selected three high-risk decisions from different June games for each account. A shared menu combined the two most likely moves from each of five methods. The selector weighted candidate losses by predicted probability. After the lists were fixed, fresh Stockfish searches graded the moves actually played. The 0.05 threshold uses a transformed engine score. Its value has no direct interpretation as a human win rate.

| Run | Maia flags in 3,600 slots | Personal flags | Net flags | Paired 95% bootstrap range for net flags |
|---|---|---|---|---|
| [Original importer](evidence/memory/frozen.json) | 1,937 | 1,946 | +9 | −18 to +36 |
| [Corrected importer](evidence/memory/adjusted.json) | 1,943 | 1,927 | −16 | −42 to +10 |

The corrected personal adjustment changed 377 of 1,200 lists. Seventy-seven accounts gained flags, 95 lost flags and 1,028 tied. The [paired calculation](evidence/memory/shortlist.py) resamples accounts. Neither run shows a clear benefit to personalizing the shortlist. A coach reviewing a completed game can inspect the recorded move directly.

## When to ask for one more move

In **1.d4 d5 2.c4 dxc4 3.e3**, White might favor a quiet center or simply want the pawn back. Try a nearby board after **2…e6**. Suppose White again chooses **3.e3**. On a third board after **2…c6**, the forecast for e3 rises from 29.7% to 55.9%, passing Nc3. A focused engine check places the two moves only two centipawns apart.

Now try **1.e4 c5 2.c3 d6 3.d4**. A second recorded d4 against **2…Nc6** raises the forecast for d4 against **2…Nf6** to 58.7%. Here **3.d4 Nxe4** drops the e-pawn. Focused scores were −0.77 for d4 and +0.26 for e5. Use this board to test what changes the plan. The [two examples](evidence/testbed/replay/demo.py) replay with stored probabilities.

The rule was developed in January 2013. In February, the model used the first game to propose an alternative opponent move. It asked for the extra choice only if its highest predicted probability on that board was at most 50%. The next distinct opponent reply matched the proposed one in **1,182 of 3,080** eligible cases. These 1,182 cases involved 606 accounts. Their actual recorded responses stood in for practice answers. The target was the player's move against a third distinct reply.

| [February forecast](evidence/testbed/evidence/february.json) | Extra answers used | Top choice matched |
|---|---|---|
| Population Maia | 0 | 41.29% |
| Original game | 0 | 44.67% |
| Extra answers selected uniformly, in expectation | 708 | 46.55% |
| Extra answers when uncertain | 708 | 47.55% |
| All available extra answers | 1,182 | 47.80% |

Against equal-budget uniform selection the gain was 1.00 percentage point, with a 95% account-bootstrap interval of 0.18 to 1.78. This comparison applies to the supported subset. Across all 3,080 cases the rule would have asked 1,888 times.

Among 592 near-even boards with two or more moves passing both searches, the selective probability model matched 43.24% of recorded choices. [Reusing the latest eligible answer](evidence/testbed/evidence/reuse.json) with a Maia fallback reached 43.75%. The exploratory difference for the model relative to simple reuse was −0.51 points, with an interval from −2.47 to +1.61.

## Three further tests of personal history

* **Weighting uncertain moves.** For 32 accounts with eight earlier games each, a personal estimate of the error rate on moves outside the engine list changed five of 124 exercise offers against a fixed weight of one half. Each rule found 34 severe errors. On 3,384 later choices the [personal minus fixed Brier difference](evidence/matching/evidence.json) was −0.000076, with a paired 95% interval from −0.002322 to +0.001911. Within rating bands, random reassignment of estimates added a dispersion penalty that explains about 80% of the gap between shuffled and correct histories.
* **An attacked piece.** A [separate replay](evidence/practical-player/results.json) used 212 accounts and 4,170 games. On 4,397 later decisions with an engine gap of at least 120 centipawns between moving the attacked piece and playing elsewhere, adding prior errors to the board-based forecast improved log loss by 0.00023 natural-log units per decision, with a 95% interval from −0.00109 to +0.00156. A correction based on the player's tendency to move the target changed 17 of 212 top picks. It retrieved 97 weaker choices against 95 for the context model.
* **Recaptures.** A [six-player historical comparison](evidence/rivals/results.json) used 1,453 earlier games and 971 later games. Each target was whether the player took back immediately. A Maia estimate calibrated on other players scored 0.06817 Brier loss. A personal offset scored 0.06807 and 16 nearby personal examples scored 0.06906. The paired game-bootstrap interval for the offset's change ran from −0.000657 to +0.000458. Games by the same player can be correlated.

These comparisons test particular uses of memory. They leave room for a coach to retrieve an important game on request, remember a preferred format or show the player a contrary example.

[Next · What a pass means](evaluation.md)
