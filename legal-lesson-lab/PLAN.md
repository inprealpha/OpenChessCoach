# Prospective protocol for a retrospective game archive

I set these comparisons after looking at the first 1,000 games and a compact sample of positions in that pilot. I did not look at the outcomes in the final calendar block before choosing the comparisons. All games are historical. This is a design record, not an independently time-stamped clinical preregistration.

## Question

Does a language model's proposal of a **specific temptation** help identify later moves that allow mate in one, beyond position geometry and a learned approximation of human choice? A second question is whether those proposals produce better concrete comparisons to show a player.

## Population and split

Stream the CC0 Lichess standard-rated January 2013 archive in file order. Exclude correspondence, players outside the recorded 800–2100 range, games with unreadable moves, turns in check, plies earlier than 7 or later than 101, boards with fewer than 10 pieces, and positions where the side to move is over three points of material behind. Use P=1, N/B=3, R=5 and Q=9. The first eligible decision per side per game must have at least four legal moves, a mating threat if that side could pass, at least one move that permits mate in one, and at least one move preventing it. Passing is an analysis test, never a playable move. The actual choice plays no role in eligibility. These filters narrow the study to a teachable opportunity and cannot establish a position is objectively tenable.

Label a decision 1 when there is at least one legal checkmate in the next ply after the actual move, whether the opponent saw it or not. Label all other moves 0. Persist one temporary numeric handle per player only inside local working files. Dedupe identical positions per player before model fitting and testing. Group dates by the archive's UTCDate, mapping the December spillover to day zero. Sort by day and file order. Fit days 0–15, select/calibrate on days 16–21, seal results on days 22–31. The pilot belongs to development. Report sample overlap and how many players have enough observations for individualized estimates.

## Comparisons

1. A constant historical rate and a pooled personal-rate correction.
2. A learned fixed-feature classifier with rating, speed, material, board geometry, threat and legal-defense information. The classifier has no identity or observed move as an input.
3. A choice model with one alternative per legal move. Estimate a distribution over ordinary human moves using common features such as capture value, check, recapture, attacking piece, mobility, king safety, rating, and whether mate is allowed. Sum its probability mass on moves allowing mate. Train on the same human decisions as the classifiers. This is an interpretable alternative to a move forecast, without a pretrained Maia model.
4. Additional language-model proposals. One concern is a player who just attacked something may try to cash in after an unexpected reply. Another is a player who moves an attacked queen or takes back on the previous square. A third is the distinction between stationary and newly moved attackers. Test the additional signal of these conditions with matched classifier and choice models. Compare with simple combinations learned from the same features. Keep an explicit negative control. Report failures and inconclusive findings.

Select a comparator using validation log loss only. Score untouched test decisions with mean log loss in natural units, Brier loss, and risk concentration in the top tenth. Use paired player-cluster resampling for log-loss differences. Distinguish between general population prediction and performance for a specific learner. No claims about intentions, causal mechanisms or improved play from predictions alone.

## Lesson and memory tests

Require a legal move, a verified mating continuation, and a preferable alternative supported by both exhaustive legal replies on the next ply and a bounded engine check. Seek a sibling position reached via legal play from a common ancestor. The same candidate action should succeed on the other board. Check the action against engine recommendations on both boards before calling it a useful comparison. Report search and rejection costs. Treat the line as one example unless all legal alternatives have actually been enumerated.

Only completed observations count. Repeated attempts, hints, imported duplicates, mirrored copies and synthetic siblings count for practice, never as independent real-game evidence. Keep draft diagnoses temporary. Test at least one example each of injected text, an illegal action, a wrong mate, a legal but losing control, stale or scarce history, an explanatory story contradicted by good performance and a counterexample to overgeneralization. Compare the number of verified sibling contrasts produced under the same search budget by an agent-specified search and a fixed policy. Report confidence limits and label all simulated or authored examples.

## Clarifications frozen before opening the test block

A pilot failure motivated a sixth proposal. In 23.Bg5 Qxe5 24.Bxd8 Qxh2#, the queen on e7 blocked the g5–d8 diagonal before the move. The rook was newly exposed. The first proposal requires a target already under attack and must reject this story. The sixth tests the disjoint case where the opponent vacates a square on the line to a pre-existing target. The two tests cannot claim the same candidate. All six predicates are listed in `examples/proposals.json`. The components baseline receives their primitive features without requiring these particular conjunctions.

Reserve days 16–18 for calibrating the combined models and days 19–21 for choosing among baseline and augmented families. Score the selected models and matched-family comparisons on days 22–31 only. For a narrow personal cue require four opportunities on at least three days, two matching failures and one case without that failure before the held-out period. This is a mechanical support threshold, never a diagnosis.

For the sibling trial take the first 120 distinct players in test order who actually followed through on a dangerous capture under proposal 1 or 6. Keep the previous two plies as the smallest game slice. Change only the opponent's last move, preserving the same candidate, target, test and turn. Pre-filter impossible contrasts with legal play. Compare a reproducible shuffle, nearest same-piece alternatives, a shallow engine ranking and an agent-designed attempt to preserve the *same* would-be mating reply. Permit each policy up to three engine-screened alternatives per eligible source. Count both overall usable contrasts and the subset retaining that legal reply. The latter is a design objective, not an independent pedagogical outcome. Log rejection reasons and verify the selected teaching examples more deeply.
