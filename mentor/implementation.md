# A small implementation for completed games

**Build the ordinary version first.** It uses the move the player actually made, the previous opponent move, up to five existing engine alternatives, a legal move generator and a warm local engine. It needs no language model, human policy, account or network request. Keep the optional two-way search off the critical path.

## Working reference

The accompanying scripts use Python 3.10 or later and the `python-chess` package. The experiments used chess module 1.11.2 and Stockfish 17.1. For analysis, place Stockfish on the executable path or set the `STOCKFISH` environment variable. The three packaged examples run without an engine. Uncached answers need one.

Run these commands in the directory containing this note.

```sh
python drill.py test
python drill.py challenge castle
python drill.py pair bishop --seed 0
python drill.py challenge guard
python drill.py probe castle --seed 0
python generator.py grade-sample.json --premium > bank.json
python drill.py pair game --bank bank.json --seed 0
```

Try `d5`, then `dxc4` in the first challenge. In the seeded bishop pair, enter `a`, `Bxc8`, then `Bxe4`. The last challenge accepts either `Na4` then `Nxc5` or `Be3` then `Bxc5`. Use `?` for a hint. The command-line drill reveals a suggested repair. A board implementation should let the player try a replacement before seeing it.

[grade-sample.json](grade-sample.json) contains three consecutive graded plies from the bishop example. A full input uses the same shape. Each row includes its one-based ply number, side, FEN before the move, played UCI move, score of the played move, and ordered candidates with UCI moves and scores. Scores are signed for the mover at that row. A candidate list may be shorter than five. The [generator](generator.py) returns an empty object if no case passes. The [drill](drill.py) accepts the resulting bank.

## Generate one case

Call the position immediately before the opponent’s move **P** and the player’s recorded move **X**. Keep the game history in production. These engine tests reconstructed standard positions from FEN and therefore did not account for repetition history. Exclude repetition-sensitive cases or analyze from the complete move stack.

1. Consider the player's turns from ply 9 onward, outside check, with the best recorded score between −200 and +500 centipawns. Treat X as potentially playable when its recorded regret is at most 110 and its score at least −180. Treat it as potentially costly when regret is at least 130 and its score at most +180. Skip the rest. Regret is best score minus move score.
2. From P, try each different opponent move in the recorded top five, at most 100 centipawns below the recorded best and scoring between −500 and +200 for the opponent. Keep X legal on both branches, with the same capture type, check status and final notation. Skip alternatives giving check. Put the recorded branch in the role suggested by step 1 and the other branch in the opposite role.
3. Require a visible consequence on the costly branch. After X, the opponent can deliver immediate mate or take a non-pawn piece for a short-term net gain of at least two pawn units. Count material from just before X, including any capture by X, the reply, promotions and an immediate legal recapture on the same square if available. Use piece values 1, 3, 3, 5, 9. On the other board that same target must still exist and no capture there may show positive net gain in this test. For mate, the other board must allow no mate in one. This check describes a short line. It cannot establish a permanent material gain.
4. Screen each surviving pair cheaply. Rank the pairs and verify the first one at the higher budget. If it fails, return no card. Cache both legal branches, the player’s proposal, the verified reply and one replacement. Mark which branch actually occurred. Keep the game’s next move separate from the engine's hypothetical punishment.

### Search thresholds

Use one thread, independent root searches and scores from the player’s perspective for the following table. Negate the engine score on the child after X. A negative measured regret can occur with separate searches. A 90-centipawn allowance describes a playable option under this filter, without claiming exact equality.

| Test | Screen at 6,000 nodes | Verify at 50,000 nodes |
|---|---:|---:|
| Best available score on costly board | ≥ −180 | ≥ −180 |
| Score of X on costly board | ≤ +140 | ≤ +90 |
| Regret of X on costly board | ≥ 160 | ≥ 170 |
| Score of X on playable board | ≥ −170 | ≥ −170 |
| Regret of X on playable board | ≤ 80 | ≤ 90 |

Require the same top punishment and visible consequence at both budgets. Verify that the suggested replacement avoids the immediate loss on that square or the mate. Prioritize real mistakes, then a clear contrast, a less extreme position, the higher-ranked alternate opponent move, lower playable regret and earlier ply. The exact tie-breaks are in `rank`.

**Apply the plausibility check symmetrically.** Let S be the best score at P from the opponent’s perspective. For **each** opponent choice, let F be the score when forcing that move at P, and B the best score for the player after it. Require S − F ≤ 135 and S + B ≤ 135. These two estimates can disagree at finite search budgets. Skip unstable cases. The real opponent move can be poor, just like a generated one. This test measures relative cost. Neither branch needs to be a winning position.

### Grade the learner’s own line

Ask for an opponent move Q, automatically play X, then ask for their reply R. X is defined by its origin, destination and promotion choice. If Q changes the notation, show the actual notation. If X is illegal, explain the task and let the player retry. A known solution can return instantly.

For an uncached legal line, use the same S, F and B test at 150,000 nodes per root for Q. Let D be the score from the opponent’s perspective after Q and X with R forced. Credit the line if it passes both plausibility checks and **B ≥ −180, D ≥ −90, B + D ≥ 170**. If the two estimates of opponent quality disagree, leave the answer unscored. If an alternative works but its concrete explanation takes longer than the visible proof, credit it and show the stored example separately. The app can cache the score at P and evaluations by position, history, engine version, restricted move and node budget.

### Optional reversal

Take the engine’s replacement move Y from the costly board. If Y is also legal on the other board, test it there once at 50,000 nodes. Require Y to score at most +160 there and trail X by at least 170. If it passes, evaluate both choices on both boards and the two opponent moves at 150,000 nodes. Apply the same symmetric plausibility checks. Each preferred move must score at least −170 and trail its board’s best by at most 90. It must beat its counterpart by at least 170. Cap the wrong X at +90 and the wrong Y at +160.

The reference exposes a second interactive proof only when both wrong moves also admit the short tactical witness. The stricter format was available in 24 of 384 evaluation games, reaching 15 of 32 players. Keep it optional. Suppress it when the extra check is inconclusive.

## Validation notes

The ordinary candidate extractor reproduced all 1,705 candidate keys in the study. The three teaching cases were separately checked at 350,000 nodes per root. The bishop fixture also verified both rook moves to e4 in the position after Bg4. The illustrative game fragment regenerates the check and the rook move from e8.

The initial, asymmetric test accepted 255 pairs. Evaluating both opponent choices removed 33, including two of 14 historical mistakes. For those two the historical opponent moves trailed the best by 248 and 259 centipawns in forced searches and by 240 and 273 in the independent continuations. The corrected screen kept the original first-ranked pair per game or abstained. No substitute pair was selected after a rejection. Replaying both disputed positions through the portable generator produced five geometric candidates apiece and no release card in either case.

The broader correction experiment separately tried an engine repair for a recorded mistake as X. It is excluded from the reference generator.

On a timing sample of 14 deliberately varied games, the ordinary generator took a median 3.6 seconds after existing grading, with a range of 0.03 to 24.7 seconds. With the optional check, the median was 4.3 seconds and the longest run 30.4 seconds. These are measurements on a shared machine with a warm single-thread native engine. Engine startup, the original game analysis and any policy inference were excluded. Queue this work after the game, cache it and allow the learner to leave before it finishes.

## Inspect the study counts

The [checker](verify_mentor.py) uses the companion study’s 255 ordinary and 57 correction assignments. The [observations](observations.json) include the 19 earlier rejections grouped by reason, each earlier ordinary assignment’s policy ranks and chosen moves, score comparisons for new submissions, and the subsequent threat cross-tabulation. The earlier 274 count is reconstructed by adding the 19 rejections to the 255 retained examples. These records do not independently establish the original engine screening or regenerate policy predictions.

The asymmetric check retained 255 ordinary examples. The additional two-sided test kept 222 of those and 40 of the 57 corrections. The [113 extra scores](actual-scores.json) fill gaps where the companion archive did not include a forced search of the historical choice and the remaining tests still allowed the example. To recheck those scores using the [pinned native Stockfish 17.1](../selection/rebuild/README.md#pinned-inputs), run the following with `chess==1.11.2`.

```sh
python3 -B verify_mentor.py ../countertest/study --engine /path/to/stockfish
```

The survival interval resamples 32 accounts with replacement 5,000 times using seed 97825. Each account contributes 12 games. The first early lesson fixes the target family. Exclude repeats of the board, the plan and reply together, or the same combination of family, moving piece type and reply destination. A later example must fall in games four through twelve.

For the separate threat count, start at ply nine, exclude checked positions on either side of the last move, require an observed next reply and limit the original best score to −180 through +500 centipawns. Deduplicate by board within player. A new threat means the last move enabled a legal capture of an unchanged nonpawn piece for at least two pawn units after any immediate recapture on that square. A large loss here means at least 160 centipawns with a resulting score at most +160. Count a match when the next listed best reply exploits that same threat. The table preserves the joint counts, not the underlying histories.

The [companion audit](../countertest/REPRODUCE.md#how-the-two-tactical-samples-relate) uses a different reverse threshold. The 46 reversals in this analysis represent 45 distinct games because one game supplies two assignments.
