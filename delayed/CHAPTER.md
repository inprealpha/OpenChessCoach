# When can one player show transfer?

**Keep one question open until the player faces a different decision.** A past mistake can supply the example. A new, unhinted first move after a delay supplies another observation. Only a comparison with a credible alternative can tell us whether the lesson helped. The historical analysis below contains no lesson recipients.

## A small protocol

| Available history | What to do now | What the evidence supports |
|---|---|---|
| No games | Offer a neutral starter or ask for a move on an unfamiliar board. | No personal diagnosis. |
| One game | Use a concrete, verifiable mistake if available. Show the opponent's reply and a surviving alternative. | One observed choice. |
| Five games | Look for the same decision in distinct games. Report opportunities as well as misses. Let the learner choose a useful example. | Repetition is observable. Stability and responsiveness to coaching remain open. |

Reserve two unseen positions from different games and puzzle lineages. Use one where an action is needed and one where the same reflex fails. Reject transpositions, mirrored repeats, recognized items and sibling edits. Keep them out of practice. If no pair is available, record that gap.

On the first return from day 7 through day 10, mix the positions into ordinary move choices, with randomized order and no topic name. Ask **“What would you play?”** Record both first commitments before feedback. A later question about the opponent's reply tests prompted recognition separately. Seven days is a trial setting. Record actual delays and any intervening review. Keep an incomplete, hinted or contaminated pair visible as such. Do not replace it with a later success. If one direction fails, teach that contrast next. If both pass, report the two choices and retire the pair.

A scripted result might read, “Seven days later you avoided mate on one of two new boards. On the second, your recapture allowed the rook to mate on d1.”

A concrete lesson could start with **8.Qh5**. The reply **8...g6** permits **9.Qxh7#**. The alternative **8...h6** avoids immediate mate. In two other games, White then faces opposite recapture decisions.

| Unseen decision | Legal result after one reply |
|---|---|
| After **13...Nxf3+** | Both **14.Nxf3** and **14.gxf3** avoid immediate mate. **14.Kh1** allows **14...Qh2#**. |
| After **16...Bxf5** | The only recapture **17.gxf5** allows **17...Rxd1#**. **17.Bd3** and **17.Rxd8** avoid immediate mate. |

These examples show scoring, with legal boards in `probe.py`. Check status and difficulty differ. Avoiding immediate mate can still lose the game. The supplied human predictor's first choices already survive on both examples, so a perfect score alone would be weak evidence of learning.

## Why reserve the test?

We masked past games for the same 32 held-out players and used 16 other players for defaults. Games 6–10 were identical across comparisons. We counted players with at least one later costly omission of the selected action. Recapturing, checking and capturing a nonpawn were broad, overlapping action classes. We required both choices legal, all near-best listed moves favoring the action, and an omission with recorded loss at least 0.10. A miss can have another cause.

| History shown | Development default | Last miss | Highest miss rate | Most games with a miss | Regularized count |
|---|---:|---:|---:|---:|---:|
| None | 23 | 23 | 23 | 23 | 23 |
| Last game | 23 | 21 | 21 | 22 | 22 |
| Last five | 23 | 20 | 23 | 21 | 21 |

The default was capturing a nonpawn. Uniform selection averaged 19. The regularized five-game choice gained two players and lost four relative to the default, a difference of −6.25 percentage points with a paired player bootstrap interval of −21.9 to +9.4. The small prior could only resolve ties here. These data offer no reason to prefer that ranking. Of the 21 players with a later miss, only six missed at their first opportunity. Eighteen of 32 made a costly choice in the reverse direction at least once. In five past games 29 players had a qualifying miss and 15 repeated one action's miss in distinct games.

**Opportunity depends on the definition.** A separate rule counted positions where at least one legal move permits immediate mate and another avoids it. We then narrowed the definition in an exploratory analysis.

| Games 6–10 | Boards | People of 32 | People with two or more games |
|---|---:|---:|---:|
| Legal choice exists | 218 | 31 | 27 |
| Human prediction ranks available | 181 | 31 | 24 |
| Ranked top three contain both outcomes | 52 | 19 | 12 |
| Also within ±300 centipawns in the supplied search | 22 | 15 | 3 |

Twelve choices allowed mate and ten received it. Eight of the twelve came from unranked boards already evaluated as severely losing. Just two fell in the last row. Report all legal events separately from a narrower practice filter.

Through game 12, only 17 players had a recorded game at least 48 hours after game 5, and 11 at least seven days later. The last filter on those seven-day-or-later games left six boards for four people. Nobody had two qualifying games. The finite archive censors follow-up. It cannot estimate return rates. In actual play record games observed, opportunities per game, errors per opportunity, errors per game and time until first opportunity. No opportunity leaves conditional accuracy unknown.

## What one learner can establish

Suppose three independent topics each have a stable 60% pass probability. Select the worst after one try on each. Its expected initial score is 0.6³ = 21.6%. Its expected retest score is 60%. That apparent **38.4-point improvement** requires no learning at all.

For a causal test, match independent lesson topics in pairs before seeing outcomes. Flip a coin per pair to teach one now and the other after the delayed test. Test both topics in an unlabeled mixture on the same schedule. Score each topic by passing both directions. Use the prespecified number of randomized pairs as the unit of analysis and swap labels within pairs under the sharp null. Report missing outcomes and worst-case bounds. Cross-topic spillover complicates attribution.

Even two successes in two independent, equally difficult attempts yield a 95% exact binomial interval from 16% to 100%. A mixed pair need not meet those assumptions. Five discordant pairs all favoring treatment still give a two-sided exact p of 0.0625. In an illustrative independent model with 65% versus 45% topic pass rates, twelve pairs detect an effect only 6.4% of the time at a 5% threshold. Individual feedback should describe what the person did. A larger randomized study is needed for credible moderate-effect estimates.

## Evidence and replication

[Butler (2010)](https://doi.org/10.1037/a0019902) tested new inference questions after a week with prose. [Cepeda et al. (2008)](https://doi.org/10.1111/j.1467-9280.2008.02209.x) found that favorable spacing depended on the desired retention interval in fact learning. [Bilalić et al. (2008)](https://doi.org/10.1016/j.cognition.2008.05.005) observed how familiar solutions directed experts' attention in chess. These studies motivate design choices. None validates this chess intervention or interval.

Run `python evidence.py` to check the tables and `python precision.py` for the exact calculations. See `REPRODUCE.md` for definitions and the legal-move demonstration.
