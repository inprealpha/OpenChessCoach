# Can a quiet defensive move change the answer?

**The conditional question is useful even with ordinary engine search.** A coach can show when the student's next step still works, what makes it fail and how the answer changes if the student meant something broader. The extra search for plan-specific defenses pays off unevenly. All numbers below concern retrieval, legal reachability and finite search. No player learning outcome was measured.

## Eligibility

Among 6,268 turns by the selected side in plies 9–90 of 256 games, 3,726 survived the quiet-move, check, repetition and score-availability screen. Of these, 1,419 met the depth-10 evaluation screen and 1,251 had a second credible quiet move. A supported timing question existed at **815 turns, 13.0% of the original turns**. One deterministic question was selected per qualifying game. The other 51 games contributed no timing question.

The 205 selected cases included 93 about a particular home minor, 32 pawn advances creating contact, 27 central space advances, 22 knight landings, 16 rook moves to pawnless friendly files and 15 castling moves. Median ply was 14. A total of 143 fell in the first ten full moves. The sample overrepresents openings, and the goal selection favors easily stated alternative steps. Goals were hypothetical. No player's intent was labeled.

## What counted as a result

A reply had to cost the defender at most 50 cp if the student adapted. Playing the intended step had to fall at least 50 cp below the ordinary guarantee or be illegal. These conditions define the main [diagnostic](METHODS.md). Each baseline gets the same expensive test of the student's intention on its selected replies. A principal variation by itself does not provide this comparison.

The first reference examined **7,093 legal replies**. For each one it searched both nonempty groups of continuations at 8,192 nodes each. The reference found a qualifying reply in 145 cases. In 89 of those, the selected reply was quiet and the intended step remained legal. This is only a screen for less obvious examples. Quiet moves can threaten tactics.

| How the replies were selected | Flags across 205 | Correct reply recovered out of 145 | Mean missed diagnostic value | Approx. nodes per case |
|---|---:|---:|---:|---:|
| One ordinary principal variation | 94 | 86 | 25.1 cp | 41,494 |
| Ordinary MultiPV, four choices | 122 | 120 | 9.3 cp | 89,127 |
| Four uniformly ordered by fixed hash | 97 | 31 | 51.6 cp | 63,658 |
| Broad shallow search, four strongest ordinary replies | 121 | 114 | 12.4 cp | 89,063 |
| Broad shallow search, alternate ordinary and plan-specific replies | 140 | 135 | 4.9 cp | 88,703 |
| Best four ordinary replies using the full reference scores | 127 | 127 | 6.4 cp | 550,845 |

A **flag** used the shortlist's own estimate. A **recovery** required that exact reply to pass the test against the common reference. A flag can identify the right board but cite the wrong reply. Missed value is the mean difference between the full hypothetical premium and the best premium visible in the shortlist with the reference anchor held fixed. Nodes include selection and continuation-group rechecks. They exclude the upstream grading export and optional direct proposal checks used by the interactive CLI.

At the fixed budget, the plan-aware four choices recovered 10.3 percentage points more than ordinary MultiPV4. The paired 95% percentile bootstrap interval was +3.4 to +17.2 points, using 4,000 resamples of the 145 positive games. This comparison reuses the reference's group scores. It measures which replies were found and is optimistic about numerical reliability.

The result changed with the diagnostic. With a 50 cp exit cost and 25 cp threshold, ordinary MultiPV4 recovered **131/143**, ahead of the plan-aware method's **125/143**. At 150 and 75 cp, the respective numbers were **113/146** and **141/146**. A rule flagging any physical obstruction selected 94 boards, only 72 of which were reference-positive. Excluding the nine cases in which the literal step was unavailable against every reply left 126/136 vs 111/136 for plan-aware vs ordinary four.

## Higher-budget check

The original 40-case audit had 28 higher-budget positives. The low-budget selections retained 20 correct warnings from 26 plan-aware flags and 16 from 20 MultiPV4 flags. The audit was then extended to the remaining 165 cases. It used the same engine, with fresh searches at **65,536 nodes per nonempty group**. This is a test of search stability. It cannot provide independent chess truth.

Across all 205 games, the deeper screen found **149 positives**. The following table uses the original low-budget selections unchanged.

| Initial method | Flags | Board remained positive | Exact cited reply still qualified | Shortlist contained a qualifying reply, even if missed |
|---|---:|---:|---:|---:|
| One ordinary PV | 94 | 90 | 80 | 87 |
| Ordinary MultiPV4 | 122 | 117 | 111 | 130 |
| Broad shallow, ordinary four | 121 | 113 | 101 | 119 |
| Broad shallow, plan-aware four | 140 | 131 | 119 | 135 |
| Every reply at the first budget | 145 | 136 | 126 | 149 |

The plan-aware method recovered 119/149, compared with 111/149 for ordinary MultiPV4. Fifteen cases favored the former and seven the latter. The paired difference was +5.4 percentage points with a 95% bootstrap interval of **−0.7 to +11.4**. There is no clear advantage at this threshold. The proportion of flags supported by the exact reply was lower for the plan-aware method, 85.0% versus 91.0%. In the 62 later positions, the two methods recovered 43 and 40 of 49 deeper positives respectively.

Changing the hypothetical exit cost and using half of it as the threshold also changed the result at higher depth. At 50 cp, ordinary MultiPV4 recovered 105/141 vs 99/141 for the plan-aware method. At 150 cp the order reversed, 106/147 vs 131/147. The first reference's all-reply premium changed by a median 7 cp, mean 11.7 cp and maximum 78 cp at the higher budget.

An exploratory caution rule required the chosen reply to score at least 70 cp using the less optimistic of the shortlist's ordinary guarantee and a separate single-PV estimate. It retained **70 correct replies in 72 flags** for plan-aware search and **68 in 69** for MultiPV4. Both missed more than half of the 149 deeper positives. The additional single-PV search has a cost. The threshold is a possible abstention policy, without a guarantee on new games.

A stronger teaching comparison asks for two quiet legal replies, each within 30 cp of the defender's best play. The planned step must remain legal after both. Its cost relative to adapting on that same branch must be at most 20 cp after one and at least 80 cp after the other. Forty-five first-budget and 47 higher-budget cases had a pair. Only **28/205** had the same pair under both searches.

A direct unrestricted and two restricted searches independently checked the initial recommendation at 65,536 nodes each. Only **140 of 205** cases still met the original score cutoffs, including 102 deeper positives. Within those 102, the plan-aware method recovered 76 and MultiPV4 recovered 72. Their difference of 3.9 points had a 95% interval from −3.9 to +11.8. The absolute difference between the direct value of the proposal and its estimate from the complete reply groups was 8 cp at the median and 30 cp at the 95th percentile. A cheap top-five ranking should be rechecked before using it as a premise.

How strategic were these examples? In 101 of the 149 positives the strongest diagnostic reply was quiet. In 89 it was quiet and both continuing the plan and abandoning it were legal. Only **12** had no check, capture or promotion for the first three plies in both higher-budget lines, counting from the reply itself. Only **three** lasted six plies. A quiet first move often led straight to tactics. This study is stronger evidence for testing timing and conditions than for teaching long-range strategy.

## Information cost

The complete search required 13,780 nonempty groups. At the first budget it used 112.9 million nodes, with a median of 1.37 seconds per case and 2.11 at the 95th percentile. The deeper check used 901.5 million nodes, with a median of 11.55 seconds per case and 37.57 at the 95th percentile. These are measurements on a shared host at low process priority. They exclude language generation, grading, human interaction and extra direct checks.

A second comparison accounted for the overhead of many short engine calls. We added ordinary MultiPV with six or eight choices at the original selection budget, and ordinary four with three times that budget. Every selected reply received the same 8,192-node continuation tests. Correctness and approximate mean nodes use all 205 cases. Wall times come from rerunning each pipeline on the original 40 cases, with the methods interleaved in a deterministic shuffled order for each case. Recomputed continuation estimates matched the original scores.

| Method | Approx. mean nodes | Median seconds | 95th percentile seconds | Flags | Cited reply qualified out of 149 | Set contained a qualifying reply |
|---|---:|---:|---:|---:|---:|---:|
| Ordinary four | 89,136 | 0.616 | 1.295 | 122 | 111 | 130 |
| Ordinary four with triple selection budget | 140,713 | 1.034 | 2.659 | 124 | 112 | 128 |
| Ordinary six | 120,628 | 0.784 | 4.033 | 135 | 122 | 142 |
| Ordinary eight | 152,642 | 1.068 | 3.608 | 133 | 117 | 139 |
| Plan-aware four | 88,711 | 0.924 | 2.804 | 140 | 119 | 135 |

Ordinary six produced the largest count of correct citations in this comparison. The plan-aware method trailed by 2.0 percentage points with a paired 95% interval from −6.7 to +2.7. Its median paired time ratio was 1.11 relative to ordinary six and 1.56 relative to ordinary four. Node counts alone miss the cost of the separate engine calls. The small discrepancy with earlier mean node estimates comes from counting actual search cutoffs for the 40 reruns. The remaining 165 use nominal nodes for rescoring.

These timing controls were exploratory. The 40-case tail measurements are especially noisy, and the complete runs above took place under different host loads. A practical starting point is four to six ordinary replies plus any specific defense the player asks about. The extra search is difficult to justify as a default on these data.

A useful answer can also be expressed without assigning a cost to changing one's mind. Of the 149 deeper positives, 88 had at least one qualifying reply that conceded nothing to an adapting player. Allowing up to 10 cp of concession yielded 103, up to 20 yielded 116, and up to 30 yielded 131. With perfect knowledge of the deeper score ordering, the first four ordinary replies would have contained some qualifying reply in 129 cases, and the first eight in 140. The maximally diagnostic reply itself ranked below fourth in 24 cases. This last distinction matters when deciding whether a broader search is worth its cost.

## When a clarification changes the answer

In a separate shared-group check, 53 of 93 questions about a specific home minor gained additional legal choices if any minor could move off the back rank. Nine warnings disappeared. In three of them, the narrow premium was at least 70 cp and the broad premium at most 30 cp. See [the g8-knight example](TIMING.md).

Three of the nine always-blocked literal steps were double pawn pushes where the player had just advanced the pawn one square. Tracking that pawn to the original destination made the goal legally reachable after 86 of 88 replies. Each case still had an economically relevant challenge. In 15 of the 32 pawn-contact questions, at least one reply let the player make the literal advance after the original opposing pawn was gone from its target square. Ask what the player hoped to achieve before treating the named move as the plan.

A supplementary check in `tempo.py` illustrates an omitted condition. In the recorded **12.Rg1 Nb6 13.g4 Nc4 14.Bxc4 Rxc4**, the apparently undeveloped f1-bishop could take a knight forking the queen on d2 and bishop on e3. Either white knight going to e2 on move 13 would have blocked this capture. But after **12...d5** the best alternative to **13.g4** scored 129 cp higher at 524,288 nodes. A coach should ask how White planned to answer a central break before endorsing a kingside pawn advance.

## When a permanent claim is justified

Both sides of the same games produced 379 distinct prefix-plus-landing proposals for quiet advanced knights within 40 cp of the screening best, restricted to absolute root scores up to 120 cp. They correspond to 376 distinct position-and-move pairs. These are correlated probes of a rule. They do not represent independent games.

* Of 197 proposals with no legal immediate pawn challenge, **133** admitted a legal pawn challenge three plies later with the knight still on its square.
* Of 69 with no possible straight route from a pawn on the required file, **five** had a short file-changing counterexample. The legal counterexamples need cooperation. They refute “never”, with no claim that either side should play the sequence.
* The generous pawn-reachability test certified **47** as permanently immune to pawn attack. Another 22 required at least one pawn capture onto a new file. A possible origin in this relaxation proves no legal route by itself.
* Of 98 pawn-supported posts with no immediate legal capture by any piece, 25 could guarantee that the same knight survives the next two opposing moves. Allowing a legal recapture by one named supporting pawn at the first exchange raised that to 97. This counts every legal reply, including losing sacrifices. It tests availability and says nothing about exchange quality.

The final exploratory pass addressed the 17 remaining unknowns. A search for a piece that could offer itself to a pawn found a challenge in five plies in 14 cases and in seven plies in three. Eleven examples offered pawns, three knights, two bishops and one a queen. These are selected examples of possibility, regardless of material cost. Their length need not be minimal.

Every challenge was extended to an actual legal capture by the same pawn and replayed with the knight stationary until the end. The capture lengths were one ply in 4 cases, three in 178, five in 133, seven in 14 and nine in 3. The other 47 positions passed an independent empty-board impossibility check. All 27 placements on d5 admitted an eventual pawn capture, including 19 where a pawn could not challenge immediately. Of 197 cases that a shortcut might call safe because a pawn cannot challenge immediately, **150** had a verified capture route. Looking only for straight pawn routes left **22 of 69** incorrect permanent claims. The final search resolved every position in this sample. The last phase was designed after examining the remaining cases, so this is a coverage result on known data. Without any engine, generating each proof or legal path took 3.7 milliseconds at the median and 352 milliseconds at the 95th percentile on the shared machine. The complete pass took 31.64 seconds of summed per-position wall time, excluding replay of the original game prefixes.

How often could one reproduce the exact [d5 lesson](LESSON.md)? Of those 98 positions, 86 allowed a quiet defensive move and quiet player answer followed by a knight or bishop taking the occupant. In 11, moving the capturing piece exposed a legal capture of a queen or rook. In 41, a legal pawn recapture would leave a protected pawn attacking a nonpawn. Only four placements allowed separate player answers showing the two different effects against the same reply and capture.

That yielded five candidate lines. At 65,536 nodes, only two lines put the defense and both student choices within 50 cp of the best at their respective roots. Both were from the selected d5 position, after **8...Nf6** and **8...Nge7**. The other three came from successive positions where the tempting defense trailed by more than five pawns. This exact pattern is a worked example with very limited observed coverage.

## Matched legal histories

For each of the 376 distinct position-and-move pairs, we tried changing an earlier opposing pawn move from one step to two or vice versa, then replaying every other move unchanged. In 284 positions at least one such history was legal, for 465 siblings in total. In 85 positions the type of pawn access changed. In 82 it became more immediate, and in all 82 the new resource was a legal pawn capture of the posted knight. We selected one such change per placement. For 58 of the 82 we could also change a different pawn without altering the access category.

On each board we measured how far the knight move trailed the best unrestricted choice. We subtracted that gap in the original position from the gap in the altered one. Large values indicate that the same move became substantially worse relative to the available alternatives.

| Changed pawn | Positions | Median increase at 65,536 nodes | Increase ≥100 cp at both 8,192 and 65,536 nodes |
|---|---:|---:|---:|
| Added an immediate capture | 82 | 455 cp | 79 |
| Same change excluding the selected d5 example | 81 | 455 cp | 78 |
| Only positions with a control | 58 | 450.5 cp | 56 |
| Control in those same positions | 58 | 27.5 cp | 8 |

In 55 of the 58 pairs, the increase for the immediate capture exceeded the control increase by at least 100 cp at both budgets. The large difference is unsurprising. Immediate captures often lose material. We should be more cautious about potential pawn pushes.

For a subtler change, restore a pawn to its home square and use the spare turn to split a different double push. The restored pawn must now have a legal straight push challenging the knight. Require no immediate pawn capture and an unchanged set of legal nonpawn captures. Only **15 of 376** positions admitted this test. Nine had no legal piece capture of the knight either, eight had a control, and 13 also admitted the easier immediate-capture exercise.

Across the 15 examples the median increase in the landing's disadvantage was 34 cp. Five had increases of at least 50 cp at both budgets and none reached 100 at both. In the eight paired examples the corresponding medians were **14 cp** for the chase and **43 cp** for the control. At 65,536 nodes the chase itself was within 30 cp of the defender's best estimate in nine cases. In six of those, leaving the knight on its square for one more turn cost at least 50 cp.

This result undercuts a simple teaching rule. The availability of a pawn chase changes what to calculate, but the knight landing can still be a good move. A different pawn move can affect the rest of the board just as much. These histories are legal prediction exercises. They are poor evidence for how much a single structural feature caused the engine score to change.

## Practical limits

An engine may disagree with itself when roots are restricted, search budgets change or the exact group of moves changes. There were no terminal rejections in the 205 selected cases. Thirteen first-reference positions contained at least one forced-mate score somewhere in the reply inventory. Two involved the maximizing witness. At higher budget three of the 149 positive witnesses contained a mate score in one of their branches. Mate scores were used only for ordering and capped diagnostic comparisons. No aspiration-window bound was used as a point score. The full search used the last complete, unbounded iteration when needed, including 7,709 first-reference and 7,090 higher-budget group searches whose final scoring event carried a bound.

A rejected intention, a terminal branch, a grossly worse starting move or an unstable estimate should suppress a confident strategic endorsement. The legal evidence can remain useful. The experiment does not test long-range strategic understanding by a model, an individual player's response, or how often a classroom explanation transfers to an unprompted future game.
