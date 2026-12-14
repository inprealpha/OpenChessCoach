# Which opening decision should be rehearsed?

**First check how the player last handled the changed board.** A sound answer is a reason to skip a repeated reminder. A different weak answer is a reason to inspect what actually went wrong. When the player’s familiar move and a specific counter really coincide, a single contrast can teach the cue. When the second board is new, label it as a test.

The most useful separation is between three questions. Does the position come back? Does this player use the move there? Is their response viable? The evidence for each comes from a different source. A human model can rank plausible replies. Only the engine and the board establish the merit and mechanism of an individual move.

## How the evidence was collected

All games are public rated standard games in Lichess CC0 archives. No outcomes or post-opening moves were used as predictors. In each month, use the last 15 games of the same colour starting before day 15 UTC. Leave a one-day gap, then score the first ten games of the same colour starting on or after day 16. A person can contribute one history per colour. The 10- and 25-game variants change the eligible sample. The slower-game check requires base time plus 40 increments to be at least 180 seconds.

| Archive | Earlier games | Later games | Eligible histories | Distinct eligible players |
|---|---:|---:|---:|---:|
| January 2013 | 54,212 | 63,217 | 1,215 | 725 |
| March 2013 | 67,714 | 85,208 | 1,619 | 974 |
| May 2013 | 77,409 | 95,835 | 1,760 | 1,065 |

Use one common sequence through the learner's previous move. The opponent can make a familiar reply G or a changed reply X. The same UCI move M must remain legal and be a reasonable choice after G. After X, it must allow an immediate capture or an attack on the newly moved piece, verified by Stockfish. The two positions differ by exactly one opposing move. Move orders in earlier histories were matched by SAN prefix. Future encounters were matched by board state including side to move, castling rights and legal en passant. Seven of 590 January histories and eight of 771 March histories differed when checking the earlier responses by board state as well.

The initial library used only early January games, including players without later games. We screened 6,943 potential changed positions paired with a particular move and retained 337 with at least one viable familiar comparison. The broad screen covered White’s turns two to six and Black’s turns two to five. The broad selection required the player to have used M at least twice at the same common prefix under any opponent reply, including at least once after a checked G. This gave 854 January and 1,121 March eligible histories. The compact deck has a stricter, separate holdout test.

## One selection per eligible history

Each entry below counts histories, at most one hit per history in the following ten games. A hit requires the exact changed board **and** the forecast move M. A gambit can be deliberate. This measure is an opportunity to discuss a choice.

| Selection policy | January hits / 854 | March hits / 1,121 |
|---|---:|---:|
| Largest estimated engine loss | 21 | 17 |
| Highest forecast chance of reaching X | 47 | 48 |
| Maia probabilities of X, M and the counter, weighted by the personal prefix count | 44 | 50 |
| Prioritize a last use of M at X, then likelihood of reaching X | 50 | 55 |
| Early public frequencies adjusted by the player’s observed moves | 53 | 66 |

In March, the last policy’s paired gain was 4.37 percentage points over largest loss, with a 95% player-bootstrap interval of 3.18 to 5.59. The gain over the simple prior-use rule was 0.98 points [0.27, 1.76]. January’s gain over that simple rule was 0.35 [−0.35, 1.07]. At 10 or 25 earlier games the extra value over the simple rule remained small. Prefer the simple rule when implementation cost matters.

Seeing one of the two boards was far more common than repeating the risky choice. The adjusted policy reached either board in the very next game for 236/854 January and 289/1,121 March histories, and within ten games for 627/854 and 841/1,121. X itself appeared within ten games for 277 and 384. M appeared there for 53 and 66. The specific forecast counter was actually played in just 35 and 38. Nothing in these figures measures the effect of coaching.

A narrower selection requires that M was the player’s last answer at X. It applies to 105/1,215 January and 120/1,619 March histories. X returned for 36 and 53, and M was used on that first return in 25 and 28. This is a much more defensible prompt, with correspondingly limited reach.

For reproducibility, let n be the player’s number of visits to the common prefix. The main score was n × the early public rate of X × the adjusted probability of M × the early rate of the counter after X and M. Public move and non-move counts acquired one half each for M, and one each for the counter. Multiply M’s odds by (1 + the player’s actual number of M moves at this prefix) divided by (1 + the sum of expected M probabilities for the opponent replies faced there). Combine that estimate with the player’s direct history at X, adding three observations of prior weight. The formula ranks candidates. No threshold was learned on the evaluation month.

The idea that tempo attacks alone might be a markedly better target did not hold up consistently. In January, 14/227 selected attacks on the newly moved piece and 39/627 immediate captures were actually met with M. March gave 24/307 and 42/814. These are selected groups, with different exposure rates and position mix.

## Separating viable responses from mere move changes

Here the unit changes. Take the first future encounter with **each distinct eligible changed board** per player. When multiple habits target that board, select one by the historical score. This produced 590 encounters from 375 people in January and 771 from 477 people in March. Label any legal choice within 45 centipawns of the 40,000-node best score as viable for this analysis. This threshold is a measurement convention used only in the study.

| Earlier answer on this exact sequence | March encounters | Chose M next time | Found a viable move next time |
|---|---:|---:|---:|
| A viable move | 295 | 10 | 271 (91.9%) |
| The risky habit M | 56 | 29 | 18 (32.1%) |
| A different weak move | 68 | 4 | 17 (25.0%) |
| No earlier answer | 352 | 30 | 251 (71.3%) |

A January-fitted logistic model was evaluated unchanged on March. Baseline features were the most recent historical rating, the log odds of Maia playing M and the log odds of Maia’s total probability on viable moves. Maia-3 5M received the full move history and the nearest rating from 1,100 to 2,100 in 200-point steps for both sides. Future opponent ratings were not used. To compute viable mass we independently scored candidate actions through more than 98.5% of the human distribution and normalized the covered mass. This set was determined by the forecast before considering the actual response.

| Inputs for predicting viability | March Brier score, lower is better |
|---|---:|
| Calibrated rating and Maia baseline | 0.1774 |
| Baseline plus whether the previous response was M, different or absent | 0.1651 |
| Baseline plus whether the previous response was viable, weak or absent | 0.1417 |
| Baseline plus all four prior states in the table | 0.1419 |

The gain from previous quality over knowing whether M had been played was 0.0234 [0.0126, 0.0332]. The quality advantage over the baseline persisted with new opponents, excluding the Scandinavian position, and on turns three and later. On turns four and later, only 54 encounters remained and the interval included zero. At 30- and 60-centipawn thresholds the four-state improvement over the baseline was 0.0425 and 0.0352. The baseline remained weaker after adding early population habit frequency, the player’s use of M at the prefix and their prefix count. Intervals use 4,000 paired resamples of players in the held-out set. They do not estimate uncertainty from refitting the model or from choosing these openings.

### A longer search and a different definition of viable

The [engine sensitivity check](robust.json) graded 1,294 candidate actions across 127 target lines from January and March at 160,000 nodes. With the 45-centipawn cutoff, 750 of the 771 March future labels and 760 previous-response states agreed with the 40,000-node version. Four previous-response states added to the recalibrated rating and Maia model improved Brier by 0.0351 [0.0225, 0.0472]. The model’s Brier fell from 0.1840 to 0.1490.

Using a winning-chance decline under 0.10 as the viability criterion, 732 future labels and 751 earlier states agreed with the original 40,000-node analysis. The four-state improvement was 0.0334 [0.0213, 0.0451]. The original candidate catalogue was kept fixed. Its M-versus-other distinction is preserved even if a move changes category under the new grading rule.

### What “knowing when” can and cannot mean here

In March, 490 encounters also had a later game with the familiar board. As a behavioral check, look for both M on the first familiar board and any viable move on the first changed board. This happened for 145/181 after a previously viable response, 6/33 after a prior M, 7/42 after a different weak response and 129/234 when the changed board was new. A different sound move on the familiar board would fail this narrow check even though it might be excellent chess.

Of 295 previously viable responses, 236 simply repeated the same move. Among the 59 who changed moves, 35 chose another viable move. Among those changing after an earlier M or another weak move the corresponding numbers were 18/27 and 17/32. These small descriptive subsets are selected after the outcome and do not measure individual understanding. A second position the player has not seen is the cleaner diagnostic. When the actual previous weakness was a different move, rechecking the concrete counter mattered. In the March first-encounter analysis only 8 of 68 such earlier alternatives also satisfied the original pressure test.

Across the 352 new March positions, adding earlier results on *other* boards with the same habitual move, pressure type and target yielded only 0.0005 Brier improvement [−0.0014, 0.0023]. One more test looked for the same move and legal reply on different boards with matching piece roles and pawn support. The player actually made the move in 156 such March decisions. Only 40 also preserved the tested engine disadvantage and near-best reply. Treat a geometric cue as a question and re-evaluate the new board.

### How to adapt without stereotyping a player

| Pre-cutoff rating | Viable on next visit, all | After a viable response | After response M | On a new board |
|---|---:|---:|---:|---:|
| Below 1,500 | 158/255 | 76/87 | 7/26 | 69/108 |
| 1,500–1,799 | 326/422 | 157/169 | 9/23 | 151/202 |
| 1,800 and above | 73/94 | 38/39 | 2/7 | 31/42 |

Use exact prior evidence before choosing how much help to give. Prior success is informative across bands. The seven higher-rated cases following M cannot support an ability-specific claim. A player who struggles can be asked to show the opponent’s next move with the pieces. A player with a prepared gambit can be invited to show their follow-up. These are design suggestions awaiting a trial.

## Which reciprocal contrasts survived?

Two rows form a reciprocal pair if they have the same parent position and each row’s viable familiar move becomes the other row’s interrupted move. The 337-case catalogue contained 48 such pairs, with several sharing the same stem or one move. At 160,000 nodes, 34 passed the stricter reciprocal check. At 850,000 nodes, 29 passed. Only 24 passed both. The result illustrates why a single shallow calculation is a poor basis for a fixed lesson.

The stricter reciprocal screen requires both directions to meet all of these conditions at each budget. The familiar move costs at most 45 centipawns and leaves at least −110. The same move on the changed board costs at least 70, leaves at most +20 and has a gap at least 50 greater than the familiar gap. The opponent move creating the changed position costs at most 100. The concrete counter costs at most 15. All seven published reciprocal cards passed both budgets. The separate [predefined compact-deck criteria](repro/protocol.md) also require a fresh search to depth 22.

The one-way items use those compact-deck criteria. Some are editorial additions beyond the initial screen. For example, Bc4 after 1.e4 e5 narrowly missed the shallow familiar-move cutoff. It satisfied the two larger budgets and depth check. The distinct [compact coverage analysis](README.md) uses only the frozen 16 cards.

The actual player experience should focus on the mechanism. Declining 4.c3 after ...Nf6 to avoid ...Nxe4 can be a good decision. Offering that pawn with a plan is also a decision a player can make knowingly. The short line in the [field guide](field-guide.md) demonstrates why “you lose a pawn” would overstate the evidence.

## Additional month with the original catalogue unchanged

The 337-case catalogue supplied a candidate for 1,245 of the 1,760 May histories. The personalized frequency rule selected a changed board that appeared within ten games in 402 cases. The player used M there in 86. The exact counter occurred in 61. The largest-swing rule produced 29 uses of M. The simple prior-use rule produced 72, while Maia with no historical adjustment produced 74. With a historical adjustment to Maia's move odds the count was 83.

The May viability check covered 885 first encounters from 551 players. The earlier decision still predicted future merit. The same January-fitted models were applied without refitting.

| Model | March Brier | May Brier |
|---|---:|---:|
| Previous quality alone, including absence of an answer | 0.1560 | 0.1719 |
| Rating and Maia | 0.1774 | 0.2011 |
| Rating and Maia plus previous use of M, a different move or no move | 0.1651 | 0.1898 |
| Rating and Maia plus previous quality | 0.1417 | 0.1636 |

The May gain over the rating and Maia baseline was 0.0375 [0.0255, 0.0502]. The gain over knowing whether M was previously played was 0.0261 [0.0163, 0.0361]. When the exact position was new, using performance on a different board with a similar pressure cue gave 0.0002 [−0.0018, 0.0021].

| May rating | All encounters, viable | Previous answer viable | Previous answer M | Other weak move | New position |
|---|---:|---:|---:|---:|---:|
| Below 1,500 | 169/276 | 83/98 | 6/18 | 5/41 | 75/119 |
| 1,500–1,799 | 353/500 | 180/207 | 6/33 | 10/34 | 157/226 |
| 1,800 and above | 78/109 | 35/43 | 1/5 | 1/9 | 41/52 |
| All | 600/885 | 298/348 | 13/56 | 16/84 | 273/397 |

The literal repetition check was again decisive. Of the 348 earlier viable choices, 268 repeated exactly. Among the remaining 80 decisions the player found a different viable move only 30 times. Earlier success should lead to fewer reminders on the exact board. A coach still needs a fresh test before drawing conclusions about understanding a wider idea.

## A direct test of the repetition explanation

The most economical explanation for the quality signal is that players often use the same move again. We fitted one coefficient in January using only a binary target indicating whether the player repeated their last move on the same board. There were 246 repeats in 313 such encounters. Maia’s probabilities for those exact previous moves summed to 126.9.

When the previous move exists, let q be Maia’s probability for it. Estimate the repeat probability as r + (1 − r) × q. Maximum likelihood yielded r = 0.638. For the quality forecast, give that weight to the previous move’s viability and the remaining 0.362 to the January-calibrated rating and Maia forecast. With no previous answer, use only the baseline. This coefficient is a model parameter on this sample. The games cannot tell us how often players deliberately copy a move.

| First encounter per player and eligible board | March Brier | May Brier |
|---|---:|---:|
| Rating and Maia | 0.17743 | 0.20113 |
| Rating and Maia plus previous quality as learned features | 0.14171 | 0.16364 |
| One weight fitted to repeated moves | 0.14095 | 0.16059 |

The learned quality model’s improvement beyond the repetition model was −0.00076 [−0.00309, 0.00160] in March and −0.00305 [−0.00523, −0.00089] in May. The simpler explanation accounts for the predictive lift here. The actual reasons for repeating a move could include practice, habit, thought or recollection.

A second diagnostic looked only at players who changed moves. Remove the previous move’s probability from the human forecast and adjust the remaining viable probability proportionally. Use the previous move’s human probability, the revised viable probability, rating and M probability as controls. Adding previous quality gave −0.00042 [−0.00215, 0.00140] on 118 March changes and −0.00060 [−0.00233, 0.00120] on 133 May changes. This fitted comparison had only 67 January changes and the subsets were chosen after observing the decision. These limits matter. The data provide little support for claiming that seeing a player’s previous sound choice reveals whether they can find a different sound move.

## How much evidence warrants a reminder?

One earlier sound response was often enough to defer a repeated correction. A conflicting sequence was less informative than a consistent one. The following [exploratory breakdown](history-depth.json) counts viable first answers among all first encounters in the broad catalogue.

| Earlier answers on that same sequence | March | May |
|---|---:|---:|
| One viable | 121/131 | 134/155 |
| Two or more, all viable | 138/147 | 140/154 |
| Mixed, latest viable | 12/17 | 24/39 |
| Mixed, latest weak | 11/20 | 7/17 |
| One weak | 17/56 | 19/65 |
| Two or more, all weak | 7/48 | 3/58 |

Adding the number of visits, an indicator of at least two visits and the proportion of viable answers before the most recent one improved on using the latest quality alone. Brier improved by 0.0036 [0.0012, 0.0062] in March and 0.0068 [0.0042, 0.0096] in May. This feature comparison also included the rating and Maia controls.

A [model using all previous moves](repeated.json) gave a similar result. Estimate the chance of the actual next action as a mixture of Maia and the player’s empirical action distribution on that board. Fit the mixing weight on January using observed moves only. For the viability forecast, blend the corresponding fraction of earlier viable moves with the calibrated baseline. Equal weighting over the player’s own prior actions gave a fitted weight of 0.680 and Brier 0.13693 in March and 0.15520 in May. Allowing older responses to lose weight by an estimated factor of 0.504 per visit gave 0.13730 and 0.15625. The extended model trained on quality yielded 0.13809 and 0.15682. The evidence remains consistent with remembering multiple earlier actions.

A narrower question concerns the same problematic move every time. Require at least one familiar example and at least two earlier visits to the changed position, with M played on all of them. Select one such case per history. Among 24 eligible March histories, the position returned for 19 and M was played on 16 first returns. Among 36 eligible May histories, it returned for 21 and M was used on 19. With one earlier visit to the changed position using M, first-return counts were 10/21 and 9/21. Separate searches for each evidence pattern allow overlap across groups.

The corresponding strict pattern in the **compact deck** covered only 13 of 1,760 May histories. The position returned for six, and M was played on four first returns. Prioritizing those cases within the published direct-first rule would have changed only two choices in the whole sample. The clearest personal evidence is scarce. A single deliberate pawn sacrifice remains possible.

## Could this be explained by move popularity or an easy board?

Two additional checks are exploratory. The first adds information to the prior-use baseline. We supply the early population habit frequency, the player’s number of visits and proportion of M at the prefix, the count of exact earlier visits, the proportion of those using M, and Maia’s log odds for the player’s exact previous response. We then add one binary signal indicating a viable last move. The second asks whether a peer’s soundness record could stand in for the player’s own. Restrict to earlier answers that differed from M. Other histories must have the same catalogue case, identical Maia rating bucket, an earlier answer differing from M and a different player. Each matched peer supplies their own historical soundness indicator in place of the player’s. All other features stay fixed. Average the predicted probabilities before scoring.

| Check | March improvement in Brier | May improvement in Brier |
|---|---:|---:|
| Added previous soundness with stronger controls | 0.0072 [0.0015, 0.0129], n=771 | 0.0129 [0.0067, 0.0188], n=885 |
| Same test restricted to a different previous move from M | 0.0160 [0.0042, 0.0277], n=363 | 0.0239 [0.0120, 0.0356], n=432 |
| Own prior quality compared with peer substitution | 0.0301 [0.0109, 0.0502], n=300 | 0.0411 [0.0217, 0.0615], n=378 |
| Same substitution with at least five peers | 0.0264 [0.0056, 0.0475], n=211 | 0.0432 [0.0199, 0.0651], n=249 |

These comparisons support a player-specific signal on the same board. The earlier response may be a remembered line. The peer substitution is a diagnostic, without a separate refit for the peer model. Intervals condition on the available peer histories as well as the trained model.

## Was the counter actually played?

Among players whose latest answer at the changed position was M, an actual earlier counter does not establish they have already corrected the issue. When the opponent chose the proposed counter, the player repeated M in 9/15 January, 12/30 March and 19/28 May first returns. When the opponent chose something else, the corresponding counts were 17/25, 17/26 and 18/28. The small samples do not support a stable adjustment. Use the game record to phrase the question accurately. A missed alternative can be shown as a possibility. An actual earlier response can be replayed directly.

## How many real choices does the compact answer list recognize?

In the compact May test, consider the first changed-board response for the 132 same-colour histories that encountered it. The proposed adjustment accounted for 64. An additional two chose a different move ranked first at depth 22. Another 17 chose one of the verified alternatives, 26 repeated the interrupted move, and 23 were outside the list. Of those 23 unlisted responses, four were within 45 centipawns at 40,000 nodes and five were within the same threshold at 160,000 nodes. Four passed both. An unlisted move must remain unresolved until checked.

The additional answers were generated before reviewing that residual set. For each position, up to two other moves with at least 10% Maia probability at rating 1,500 were considered. For each reciprocal pair, the common third candidate maximized the lesser of its two Maia probabilities. A retained extra move had to be within 45 centipawns at both 160,000 and 850,000 nodes, with a depth-22 winning-chance loss below 0.09 and a successor evaluation above −120. Four of seven common candidates passed on both boards. Only one candidate per pair was checked this way. A failure says nothing about other common plans.


## When would this check actually come up?

Each selected history has one exact common prefix and a usual reply G. The decision immediately after that prefix can occur even when the opponent chooses a reply outside the pair. In the first later game of the same colour, 261 of the 436 direct-or-optional histories reached this exact move sequence and had a decision to make. M was legal in 260 and was played in 177. Of those 177 uses, 116 occurred on the familiar board and two on the changed board. Another 59 followed an untested reply. They are occasions to ask the question. No chess recommendation is implied for the untested positions.

| Selection and follow-up | Decisions assigned | Either board, first game | Changed, first game | Habit on changed, first game | Either in ten | Changed in ten | Habit on changed in ten |
|---|---:|---:|---:|---:|---:|---:|---:|
| One per colour, next game of that colour | 436 | 147 | 17 | 2 | 393 | 132 | 28 |
| One per person, next game of chosen colour | 381 | 132 | 16 | 2 | 346 | 117 | 22 |
| One per person, next game of either colour | 381 | 71 | 10 | 1 | 294 | 67 | 15 |

One selection per person uses the same direct-first rule across both available sides. The assigned colour was actually played in 219 of the 381 first games of either colour. A game in the opposite colour cannot supply evidence for this decision. The primary figures use the first game starting in the later evaluation period, after the one-day gap. Neither player who used M at the exact changed position in the first same-colour game received the studied counter.

An [adjacent-games sensitivity](next-adjacent.json) included earlier games through May 15 and used UTC start order with no gap. It supplied 1,847 eligible histories from 1,118 people. The same policy covered 457 histories. In their immediately following same-colour game, 269 reached the common prefix and a decision, 187 used M, 147 saw either studied board, 15 saw the changed board, three used M at that board and one encountered the studied counter. With one choice per person and no advance knowledge of colour, these last four counts were 74, ten, two and one among 400 people. The sample changed and game start times do not rule out overlapping games at the boundary.

The practical takeaway is a check to make when the usual move comes to mind. The intervention would be misrepresented as preparation for a specific next-game mistake.

## What happens if the coach favors a two-way contrast?

The original 436 direct-or-optional cases anchor this comparison. Only 101 had more than one candidate. Fifty-eight had both one-way and two-way choices. All policies prioritize the 75 direct cases over optional challenges. The next tiebreaker is the only change. Count-only and recency-only comparisons retain the original score if the tiebreaker is tied.

| Preference | Selections changed | Two-way selections | Shared plan available | Either next game | Either in ten | Changed in ten | Habit there in ten |
|---|---:|---:|---:|---:|---:|---:|---:|
| Familiar count × public rate of the changed reply | 0 | 101 | 80 | 147 | 393 | 132 | 28 |
| Familiar count alone | 11 | 97 | 77 | 147 | 394 | 130 | 28 |
| Most recent familiar example | 10 | 102 | 80 | 145 | 392 | 132 | 28 |
| Favor a two-way contrast | 36 | 137 | 113 | 141 | 384 | 133 | 31 |
| Favor a shared plan | 33 | 134 | 113 | 141 | 387 | 134 | 31 |

Preferring the shared plan reduced the fraction reaching either board within ten games by 1.38 percentage points [−2.54, −0.45]. Its changed-board difference was 0.46 points [−0.70, 1.81]. A shared plan can help a learner who asks for flexibility. These exploratory results give little reason to complicate the default priority order.

## Did the suggested reply itself preserve the distinction?

A [two-million-node check](stress.json) preserved the cost of every published habit on the changed board. The differences ranged from 69 to 786 centipawns. The selected immediate reply was ranked first on all 23 directions. For each of the seven reciprocal comparisons, the familiar and adjusted choices also remained within 22 centipawns at this budget. Across all 23 directions, including the one-way items, the largest familiar-move gap was 35 centipawns and the largest adjustment gap was 22. The French and Caro-Kann bishop examples were near the threshold, at 70 and 69 centipawns.

The [explicit successor checks](witnesses.json) forced each named counter before evaluating the resulting board, even when that counter was the top choice. Every changed-board score still declined on the learner’s side after playing both the habit and its counter. All 30 listed alternatives received a separate child search.

| Search | Smallest raw decline after counter | Largest raw cost of proposed adjustment | Largest raw cost of another listed choice |
|---|---:|---:|---:|
| 160,000 nodes | 58 cp | 19 cp | 40 cp |
| 850,000 nodes | 67 cp | 20 cp | 42 cp |
| Depth 22 | 54 cp | 24 cp | 33 cp |

These are raw root-versus-successor differences, including independent searches of top choices. They answer a narrower question than a score obtained by assuming optimal subsequent play. In the French bishop example the depth-22 decline after the named counter was only 54 centipawns. Show the pawn’s attack on the bishop. Avoid dramatic material claims.

After 4.c3 Nxe4 in the Italian, White has seven pawns and Black eight. In the checked continuation 5.Bd5 Nf6 6.Bxc6 dxc6 7.Nxe5 both sides have seven pawns and equal nominal material. From White’s perspective the final position scored −94, −93 and −101 centipawns in the three searches. Recovering the pawn in one line does not imply equality. These are example moves, with no claim that either side is forced to follow them.

## Scope

The data come from active online players in 2013. Ratings, time controls and opening frequencies do not automatically represent today’s users. The same people can appear in different months, and two histories can share a game. The human model’s original training data may overlap older public games. Its forecasts are auxiliary, and the primary historical ranking uses only public early frequencies and prior personal choices. No rating gain, learning gain, long-term retention or causal treatment effect was measured.
