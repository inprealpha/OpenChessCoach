# 4 · What a pass means

[Questions](Questions.pgn) · [Annotated answers](Answers.pgn) · [Contents](README.md)

## Start one turn earlier

Use position 6. Give the player the move they intended to play.

> White plans to castle. Black moves first. Can you leave castling legal and make it a mistake?

The game continued **…d6 O-O**. Try **…d5 O-O …dxc4**. The extra step lets the pawn take the bishop, with no immediate recapture. Return to the board after …d5 and find a repair such as **Bd3**. The player can leave with a concrete question for the next game. *After their last move, what could they take somewhere else?*

Position 7 guards against an overly strict grader. Both **Na4 a6 Nxc5** and **Be3 a6 Bxc5** exploit the threat. In position 8 the bishop on g4 can capture a rook checking on c8. On f3 it covers e4 instead. These are examples of changes the player can explain directly on the board.

### A grader needs to accept other sound answers

Across 384 games from 32 accounts, the first screen found 274 candidate pairs. After a second check 255 remained. The initial check let some costly historical moves through. Requiring both opponent choices to stay within 135 centipawns of the engine’s best move reduced the count to 222. Only 12 of those 222 involved a costly plan the player actually chose on the dangerous board. Label the rest as variations.

| Task given to a human-move predictor | Successes among 222 examples |
|---|---|
| Identify the safer board by comparing probabilities for the proposed move | 221 |
| Given the dangerous board, name the expected punishment | 218 |
| Generate the setup and punishment, requiring the stored moves | 53 |
| Accept additional lines that passed the same engine criteria | 72 |

Of the 19 additional lines, 13 had an immediate material or mating consequence. The [reduced record](evidence/mentor/decisions.csv) retains the engine scores and success indicators. The predictor was trained to predict ordinary moves. These results expose shortcuts and grading errors. They say little about how difficult people would find the exercise.

### Can the solver ignore the proposal?

A separate sample of 256 games yielded 144 exercises. The table uses the earlier grader (0b778b9). The solver had to propose an opponent setup, a punishment if the plan went ahead and a repair in place of the plan. It committed to all three before scoring. Only 13 of these games followed the costly branch.

| Solver | First 49 | Next 95 | Full passes |
|---|---|---|---|
| Rules only, plan hidden | 22 | 43 | 65/144 |
| One short engine search, plan hidden | 29 | 51 | 80/144 |
| Same search, plan visible | 43 | 79 | 122/144 |

Seeing the plan gained 42 passes and lost none. Regrading the same submissions at a601abe yielded 60, 76 and 117 passes respectively. The stricter rule left 135 cards meeting all four original checks. On that subset the later grades yielded 57, 71 and 110 passes. A high score can also come from recognizing threats that work after any irrelevant move. The rules-only solver and follow-up checks were exploratory. The generator and grader used related tactical criteria and the same engine family.

A second check held the dangerous setup fixed and showed either the proposed move or the accepted repair. Each position supplied both labels. A threat detector ignoring the proposal necessarily scored 144/288 because the input stayed identical. Playing the proposal first raised its score to 285/288, including three false alarms on the repairs. The [decision rows](evidence/transfer/decisions.csv) retain each solver's verdict. For a learner study, show only one version per unfamiliar position and include sound original plans.

### The coach can change which skill looks weaker

On a constructed board, two of Black’s fourteen legal moves prevent immediate mate. Ask the player to find a defense and, separately, to find a mating reply after a bad Black move selected by the coach. Each bad move leaves White 26 legal choices.

| Bad move shown | Mating replies | Defense only correct | Reply only correct |
|---|---|---|---|
| …Rd2 | 1/26 | 50/364 | 12/364 |
| …Ka8 | 6/26 | 40/364 | 72/364 |

The [enumeration](evidence/one-choice/one-choice/imbalance.py) counts all 14 × 26 answer pairs with equal weight. Switching the demonstrated move reverses which side appears easier, even with perfect grading. Uniform play is an artificial control. Similarly, a rule that looked only for checks the opponent could not recapture solved [10 of 12 curated mate questions](evidence/opportunity/trios.json). King escapes were the exception.

## Apparent recovery without an assigned lesson

A retrospective check selected the first comparable opportunity in a game before reading the response. A contested capture had to look reasonable on material. Other captures and decisions to decline counted. The sample had 1,698 decisions across 100 accounts, including 289 losses of at least 120 centipawns at depth ten.

* **Follow the first error.** Among the 81 accounts with a qualifying later board, 72 avoided another severe error. That is 88.89%. The new board had a different opening code and target square and came at least two calendar days later.
* **Keep each account's error count fixed and move the errors around.** The [exact calculation](evidence/limits/reassignment.py) averaged 81.78% recovery. Of all allocations, 3.91% reached the observed rate. Restricting the comparison to allocations with 81 eligible accounts raised this fraction to 5.85%. Exchangeability across positions of varying difficulty is a strong assumption.
* **Use the same calendar of games for everyone.** For all 100 accounts, average error rates rose from 16.45% in games 1–10 to 18.26% in games 11–20. Select only the 41 accounts with two or more early errors and the rates fall from 29.78% to 20.26%. The [same outcome records](evidence/retention/results.json) support both descriptions.

A related trap is to count only opportunities selected by a preferred topic. A five-game personal rule nominated two recapture topics, eleven check topics and nineteen nonpawn capture topics. Across the next five games, 21 of 32 accounts missed their assigned action at least once. The common nonpawn capture topic found 23. The rules exposed 406 and 463 opportunities respectively. Restricting each account to the first three opportunities gave 10 and 8. Across every reassignment of the same topic mix, 86.6% reached the personal count in the whole window and 54.9% reached it in the first three. The latter check was exploratory.

**Keep the denominator visible.** A player can miss a chance, face no such chance, skip a probe or play a game outside the recorded archive. Each calls for a different entry.

[Next · Should the coach change how it teaches?](teaching.md)
