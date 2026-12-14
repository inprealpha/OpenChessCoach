# One move changed

The coach starts from a position the player has reached and changes one opponent reply. The player tests whether their normal move still works, plays the opponent’s concrete answer and then chooses their own response. The useful thing to remember is a square to inspect or a line to trace.

After 1.e4 e5 2.Nf3 Nc6 3.Bc4, Black can play ...Bc5 or ...Nf6. Before Ng5, trace the queen’s path from d8 to g5. A knight on f6 blocks it **and** attacks e4. The same knight makes Ng5 viable and turns c3 into a pawn offer. A player who wants that gambit can show how they continue. The [field guide](field-guide.md) explains how to teach this on a board.

**Start with the player’s last answer, then look for agreement across earlier visits.** The [wider catalogue](findings.md) contained 337 combinations of a changed position and a move. In March 2013 we counted the first encounter with each eligible changed board per account in the later games. That gave 771 encounters across 477 accounts. A player’s previous answer on the same board added information beyond their rating and Maia’s forecast. Of 295 earlier responses within 45 centipawns of the best move, 271 were followed by another move within that margin. Among 68 earlier responses that avoided the specific habit but fell outside the margin, 17 were followed by a move within it. In both later months, adding [one weight fitted to move repetition](copying.json) to the calibrated baseline matched or beat a model trained to use the previous answer’s quality. Exact-board consistency alone can explain the predictive gain. Use a fresh position to test whether the player can recognize the idea elsewhere.

## What the offline deck covers

The [deck](deck.json) has 16 cards for turns two through five. The [index](cards.md) shows all 16 in chess notation. Seven work in both directions. Nine contrast one familiar choice with a different opponent reply. We checked each direction with Stockfish 17.1 at 160,000 nodes, 850,000 nodes and a fresh depth-22 search. The card list was frozen before the May coverage analysis. A [longer check](stress.json) at two million nodes preserved the immediate counter on all 23 directions. Four two-way cards also include one verified plan that is sound on both boards.

For the main May test, 1,065 active accounts supplied 1,760 eligible same-colour histories, each with 15 earlier games and ten later games. Each row selects at most one item per history. “Next game” means the first later game of the selected colour after the study’s one-day gap. The one-way and two-way rows overlap. “Either” includes the familiar board. “Changed” requires the actual changed position. “Played habit” requires the familiar move there at least once.

| Earlier evidence and card set | Histories | Either next game | Either in ten | Changed in ten | Played habit in ten |
|---|---:|---:|---:|---:|---:|
| Matched history, one-way | 593 | 243 | 555 | 230 | 45 |
| Matched history, two-way | 202 | 41 | 165 | 78 | 10 |
| Matched history, combined | 633 | 231 | 577 | 254 | 44 |
| Direct or optional, one-way | 351 | 141 | 325 | 114 | 25 |
| Direct or optional, two-way | 143 | 24 | 116 | 37 | 7 |
| Direct or optional, combined | 436 | 147 | 393 | 132 | 28 |
| Direct evidence only, combined | 75 | 27 | 72 | 27 | 13 |

A **matched history** requires the familiar move after the usual reply and at least two uses across the two boards. A **direct case** also requires that the most recent response to the changed board was that same move. An **optional test** requires the familiar move twice on the usual board and no earlier encounter with the changed board. Direct cases take priority. A direct case can be a deliberate sacrifice.

The direct-or-optional rule matched 381 accounts. A direct case was available for only 70 accounts. Of 75 histories selected directly, the changed board appeared again for 27 and the habit recurred on the first return for 12. Of the remaining 361 optional selections, the board appeared for 105 and the habit for 14 on first encounter. The specific counter was played at least once in 19 of all 436 selected histories. The changed board appeared in the first later same-colour game for just 17. Only two of those 17 histories included the pressured choice in that first later game, and neither opponent gave the specific counter. An unseen alternative belongs in an optional test.

The check is most useful **when the usual move comes to mind**. In the first later game of the same colour, 261 of 436 reached the same opening sequence with some opponent reply, and 177 actually used the familiar move. Fifty-nine of those uses followed an untested reply. Ask the question there without assuming the answer. With one choice per account and the next colour unknown, 71 of 381 saw either studied board in the first later game, ten saw the changed board and just one used the named habit there. The [timing check](next-game.json) and a separate [gap-free analysis](next-adjacent.json) explain the denominators.

The compact deck is concentrated in a few common openings. One Scandinavian example accounted for 135 of 436 selections. The Italian Ng5/c3 comparison matched 31 histories and was selected seven times. It works well as a demonstration. The player’s own moves determine whether it fits as a personal lesson.

With 10 earlier games, the same direct-or-optional policy matched 454 of 2,048 eligible histories. With 25 earlier games it matched 345 of 1,380. The eligible populations differ. All figures describe earlier and later games, without an intervention. They cannot establish that practice leads to better play.

## Where the evidence lives

- [Field guide](field-guide.md) and [data contract](schema.md) explain the teaching decision and move arrays.
- [Card index](cards.md), [deck](deck.json), [proofs](proofs.json), [audit](audit.json) and [optional probes](probes.json) give machine-readable evidence for the exact positions.
- [Coverage](coverage.json) gives the compact results by history length, colour and card type. The [reciprocal screen](switches.csv) includes every qualifying reciprocal pair and the failures at larger budgets.
- [Alternative choices](answers.json) include 19 actual responses beyond the proposed adjustment. At least four unlisted responses passed both supplemental checks. Keep unlisted moves open to review.
- [Findings](findings.md) explain the separate study of the 337 catalogue entries, simple baselines, rating bands, controls and limits. Its coverage estimates belong to the wider candidate library.
- [Replication](replication.md) explains the fast legal-move audit and full rebuild from public CC0 games. Original study scripts and the dated analysis plan are in [repro](repro/).
