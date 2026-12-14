# Which part of a chess lesson needs an agent?

> **Release note.** The PGN fixture uses a constructed move order and a dummy date to demonstrate the same closing tactic. Timings and historical counts refer to the original experiment.


**A good use of an agent is to propose a question that survives a change of position.** A weak use is to turn one mistake into a story about a player. Across 67,213 decisions from two historical months, the agent-authored conditions did not establish a forecasting advantage over a strong automatic alternative. A verified question did give the coach more opportunities to offer useful comparisons.

## Start with an actual decision

In the [sample game](examples/sample.pgn), White played **15.Na4 Qd5 16.Nxc5** and lost to **16...Qxg2#**. The queen had been on the bishop's diagonal. When it moved to g2, the bishop on b7 guarded it. White could have played **16.Nf3**, blocking the diagonal. The local engine checked that defense at depths 12 and 15.

A useful next question is *could your king take the checking queen?* No claim about greed or tunnel vision is needed. Try that question as Black in another game.

| Last move by White | Black's capture | What White can try | What changes |
|---|---|---|---|
| 12.Bd3 | 12...Nxc3 | 13.Qxh7# | The bishop on d3 guards h7. Black has no legal reply. |
| 12.Bb5 | 12...Nxc3 | 13.Qxh7+ | 13...Kxh7 is the only legal reply. |

Both branches follow 11...Nd5 from the same predecessor. The first is the game position. The second comes from changing only White's legal move. Black can play **12...h6** against Bd3. Against Bb5, the tested capture was within 54 centipawns of the engine's top choice at both checked depths. In that comparison the queen check is a test of the defender's reasoning. White may prefer a different continuation.

A later exercise puts White to move after **8.Nxd4 Qc7**. The tempting **9.Nxc6** allows **9...Qxh2#**. The bishop is now on b8. The same king decision survives changes in color, square, geometry and game. The program checks all legal replies again.

[Run the paired exercises](README.md) · [Inspect the checked branches](examples/studies.json) · [Inspect the later positions](examples/transfer.json)

## What the data can answer

The unit is a choice where the player is outside check, a hypothetical pass exposes mate in one, and at least one real move allows that mate or another immediate mate while at least one prevents all immediate mates. The pass is an analysis probe only. A failure means the actual move left a legal mate in one. It counts even when the opponent missed it.

| Public standard-rated archive | Source games | Eligible decisions before deduplication | Retained decisions |
|---|---:|---:|---:|
| January 2013 | 121,332 | 33,647 | 33,158 |
| February 2013 | 123,961 | 34,534 | 34,055 |

Both months use one qualifying position per player per game and deduplicate positions within a player. The recorded rating range is 800–2100. Calendar selection, material and move-count filters are in [the protocol](PLAN.md). The January data include the archive's small December spillover. February excludes 166 records outside the calendar month.

I inspected a 1,000-game development pilot, wrote six testable conditions and froze them before inspecting January's last ten days. A local legal-move oracle was independently compared with exhaustive enumeration on **12,180 boards**, covering 30,827 legal checks. The released examples always use exhaustive checking. February tests the follow-up ideas on later games. Some players and openings can recur.

### Can the proposals predict an error?

On the 10,889 January test decisions, 1,570 actual moves allowed mate in one. The strongest baseline selected on the preceding window combined a learned position model, a human move forecast and a small player-specific correction. The forecast is a conditional logit over legal moves trained on these games. It is a lightweight stand-in for a human policy model. No Maia weights were used.

| Policy | January test log loss | Brier loss |
|---|---:|---:|
| Training prevalence | 0.412563 | 0.123414 |
| Personal rate with shrinkage | 0.407680 | 0.122157 |
| Selected baseline with component features | 0.367362 | 0.111903 |
| Same family with agent conditions | 0.367410 | 0.111901 |

Lower is better. The paired log-loss difference was **+0.000048**, with a 95% player-cluster bootstrap interval of **−0.000694 to +0.000773**. The differences are too small to justify a model call for ordinary risk estimation. The best test score among the listed model families in the [full comparison](results/comparison.json) came from a combined component model without the personal correction. Selection used earlier data, so I kept the selected comparison above.

### Can the proposals predict the specific move?

The agent looked for ways a player might continue a plan, recapture, move an attacked queen, or take material while another piece threatened mate. All candidate features were computed before looking up which move was played.

| Move model, lower log loss is better | January holdout | February |
|---|---:|---:|
| Ordinary move features plus primitive facts | 2.160421 | 2.178571 |
| Six agent-authored conditions | 2.154690 | 2.170293 |
| Six automatically selected conditions | 2.153965 | 2.170390 |

On February's 34,055 moves, the agent model beat its component baseline by 0.00828 nats. The automatic selector screened 236 distinct conjunctions of the same predicates. Against it, the agent model's difference was **−0.000097** with a 95% interval of **−0.000947 to +0.000755**. February top-choice accuracy, splitting ties, was 32.85% for the proposed model and 32.80% for automatic selection.

Two findings changed the design.

* **Moving an attacked queen was a real signal.** When the potential mating piece had stayed put, the attacked queen moved 780 times in 1,150 informative February decisions, against 504 expected by the component model. The automatic selector ranked this condition first. Within the subset offering a dangerous queen move, players made that precise mistake 150 times in 980 opportunities. Even the improved forecasts underpredicted it. The model cannot tell whether a player consciously noticed the attack.
* **My original continuation story was unreliable.** I expected players to be drawn to captures by a piece they had just moved against an existing target. In February they chose those moves 1,572 times in 12,605 informative decisions, against 1,710 expected. The sign went the other way. This pattern can still support a useful exercise after a particular error.

These are descriptive residuals relative to a fitted model. The action counts include safe choices. The separate mistake counts require mate in one. Intervals are exploratory and unadjusted for multiple conditions.

[January move scores](results/jan_moves.json) · [February replication](results/feb_moves.json) · [Six proposals](examples/proposals.json)

## Should a coach remember a pattern?

Suppose a recurring prompt requires four independent chances over three days, two matching misses and at least one different outcome. For the continuation test, 44 players met that threshold before the January holdout. Only 34 had another qualifying chance during the holdout. Across 155 subsequent chances there were **eight matching mistakes**, against 7.4 expected without the additional personal correction. The personal correction raised log loss from 0.1725 to 0.1845 on this small subset.

A second replay used the stricter product rule. It retained at most 12 opportunities over 28 days, required a successful defense and rested a cue after three consecutive defenses. Among 1,982 accounts with at least one such opportunity, 65 reached the offer threshold. Of the 54 who then had another chance, 42 defended, nine made a different mistake and three repeated the specific capture. Thirty-five eventually reached the rest condition. No prompt was actually delivered. These results give no estimate of learning.

The coach therefore keeps a small record of **what happened**. A matching failure, a different failure and a successful defense remain distinct. Hints, synthetic siblings, exercises, retries and duplicate positions cannot increase the real-game counts. The agent cannot write a diagnosis. A player may still request an immediate, one-game explanation.

[Aggregate replay](results/memory.json) · [Local ledger](memory.py)

## Search for a fresh lesson or reuse one?

In each month I took the first 120 distinct players in test order whose actual move followed through on a dangerous same-piece capture. In February, 61 original positions missed the initial engine screen and one more was unstable. That left **58** with a plausible defense. One of those had no legal comparison preserving the desired action. The high rejection rate matters. A legal escape from immediate mate can still leave a hopeless position.

For each remaining position the program changed only the opponent's last legal move, held the capture and target fixed, and screened at most three candidates per policy. All successful exact comparisons had to keep the same checking piece, move and target, permit a legal answer in the changed position, and pass a depth-12 and depth-15 check.

| Ordering | January exact pairs from 120 | February exact pairs from 120 |
|---|---:|---:|
| Deterministic shuffle | 1 | 6 |
| Nearest alternative by the same piece first | 3 | 8 |
| Shallow engine ranking | 3 | 9 |
| Engine ranking with matched extra search budget | 4 | 8 |
| Agent's ordering | 3 | 9 |
| Agent's exact-reply constraint followed by engine ranking | 4 | 10 |

The hybrid gained one February pair over ordinary shallow ranking. Eight sources succeeded under both policies, two only under the hybrid and one only under ordinary ranking. The [paired 95% bootstrap interval](results/feb_intervals.json) spans −1.67 to +3.33 percentage points. Those few cases do not establish superiority. The stronger opportunity came from **reusing verified examples by the question they answer**. I froze six January pairs before assessing February coverage.

| Retrieval condition | Matches among 58 playable February positions |
|---|---:|
| Same board after normalizing colors | 0 |
| Same king action, checker and guard types, checking move coordinates and king destination | 4 |
| Same king action, checking piece type and guard type | 35 |
| Same king action and checking piece type | 42 |
| Same king action only | 50 |

The recommended match rate of 35 in 58 is 60%, with a descriptive 95% Wilson interval of 47% to 72%. The first eligible accounts in the archive are a convenience sample. The last two rows are broad upper bounds. The recommended row requires a concrete apparent king move, a single other attacker covering its destination, and matching roles in the study. A king capture and a quiet escape are different questions. A match cannot establish what the player was thinking.

In a post-hoc overlap check, four of the ten newly generated exact pairs were already covered by the recommended bank rule. **Look up the six studies first, then search the 23 uncovered cases.** Six more exact comparisons become available, covering 41 positions in all. For the other 17, show the one verified line or move on. A reused exercise and a contrast from the player's own game offer different experiences. Their combined availability does not show equal teaching efficacy.

[January search](results/sibling_search.json) · [February search](results/feb_sibling_search.json) · [Deeper screening](results/feb_depth.json) · [Retrieval](results/retrieval.json) · [Overlap](results/overlap.json)

## What fooled the prototype

1. **An apparent prior plan.** In 23.Bg5 Qxe5 24.Bxd8, the queen on e7 had blocked the bishop's route to d8. The rook became a target after the queen moved. The original “same target” predicate had to reject this plausible explanation. A separate predicate tests the newly exposed target.
2. **Identical coordinates.** The first comparison search accepted the same UCI string on both boards. In one case `e4h7` meant Qxh7# on one board and Bxh7+ on the other. Three initially matched examples changed the attacker. I tightened the check and reran both policy comparisons. The table uses the corrected results.
3. **An attractive shallow answer.** A legal comparison involving ...Qxd4 scored −93 centipawns at the larger initial budget. At completed depth 15 it scored −212 versus −22 for the top move. The second pass withheld it.
4. **A confident but unsupported plan.** The parser rejects unknown actions, additional memory fields, stale study references and an instruction to test a king capture when the only escape is a quiet king move. A verifier checks every offered study. An invalid plan falls back to an unhinted board.

[Blocked target](examples/blocked_target.json) · [Changed attacker](examples/different_attacker.json) · [Unstable control](examples/unstable.json) · [Regression suite](test_coach.py)

## When to spend a model call

Keep routine review, proof lookup, move grading and follow-up scheduling local. Invite an agent to propose a new comparison when the current rule fails, or to select an exercise from a player's volunteered question. If the player selects “Can I take it?” directly, the answer is already a chess query.

I authored the proposed conditions and eight illustrative routing choices as the designing AI agent. These are design examples and recorded responses. I made no external model calls. The benchmark counts the text of reconstructed inputs and outputs using `o200k_base`. It excludes hidden context, message framing and any unobserved reasoning tokens.

| Example | Input tokens | Output tokens | Illustrative cost | Illustrative time |
|---|---:|---:|---:|---:|
| Six-example discovery packet | 441 | 217 | $0.002618 | 5.93 s |
| One volunteered question, median | 121 | 19 | $0.000393 | 0.98 s |

The scenarios assume $2 per million input tokens, $8 per million output tokens, half a second to begin and 40 output tokens per second. They are neither a price quote nor measured API latency. For context, the median first 32 public games per player used about 5,465 tokens for move text alone. A narrow question requires much less context.

Local measurements on a shared machine gave 0.015 ms median for routing validation, 4.00 ms median wall time and 2.03 ms CPU time for full cached-study verification, and 0.26 ms median for bank matching after the original-position screen. A separate [end-to-end benchmark](results/latency.json) on the sample PGN took 531 ms median including engine startup, 367 ms with the engine running, and 4.4 ms in automatic mode when the evidence was too sparse to call the engine. These in-process times exclude Python startup. The [timing record](results/budget.json) includes tail latency. [A fresh Stockfish run](results/validation.json) reproduced the packaged scores for all six pairs and four transfer cases.

## What would establish actual improvement?

Randomize consenting players after their first eligible postgame incident. Give both groups the same time and board access. Compare a standard verified explanation with a lesson chosen from the player's specific conjecture, followed by a matched comparison. Keep prompts out of live play. Score the next unseen, eligible decisions in completed games by the same legal rule. Also include controls where taking the material is sound, so discouraging captures indiscriminately cannot look like improvement. Report the share of players who encounter another opportunity, time to that opportunity, attrition and uncertainty by player. A rating increase or a correct repeat of the training board would not answer that question.
