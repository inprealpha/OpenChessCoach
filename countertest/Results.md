# Can a chess exercise test whether the player saw a particular threat?

**Use an open board and ask for the continuation.** A simple material count solved almost every two-choice question. Searching the whole board made the intended move matter, but a short rule still generated most successful lines. This audit tests the assignment and grader. It provides no evidence about lasting improvement in people.

## What was tested

We audited 312 previously selected tactical assignments from 268 games involving 32 study accounts from the [public repeat-player sample](../selection/METHODS.md#sampling), covering 306 distinct starting positions. Of these, 255 use a move played in the game and 57 use a proposed correction. The same game can contribute to both groups. Each example already had an immediate material or mate witness in one branch. The broad concerns and baseline families were recorded before reading the files. Specific rules and stress cases were developed after inspecting the protocol. These figures describe the selected set.

For a two-choice exercise, simply choosing the hypothetical branch would score 298/312 if the learner could recognize the game. Hiding the labels does little by itself. Play the proposed action on both boards, then compare the best immediate capture, subtracting what a legal recapture on the same square would recover. Give mate priority. This rule picked 311 designated branches, tied once and missed none. Choosing the branch where the rating-conditioned policy gave the attempted action lower probability scored 310/312. Neither result establishes that a solver could produce a defensive move independently.

## Open play

We enumerated 10,014 legal first moves. The proposed action had to stay legal and preserve the moving piece, destination, capture type and en passant status. For the targeted strategies we retained material or mate threats worth at least two pawns after subtracting what the attempted action captured. The median shortlist had four moves. The assignment supplies the intended action and whether it captures a particular piece type. The rule favored initial moves that avoided an immediate material loss, then maximized the threatened gain. The search variant instead asked Stockfish to choose among the shortlisted moves using 2,500 nodes total, skipping search for 47 singleton lists. The first two baselines chose from the original board without knowing the intended action. Every strategy then used the same material rule to supply a concrete reply.

| First move selection | Exact supplied move and reply | First move works with best reply | Submitted line passes |
|---|---:|---:|---:|
| Rating-conditioned policy | 69 | 99 | 89 |
| Stockfish, 50,000 nodes | 113 | 146 | 138 |
| Targeted material rule | 172 | 251 | 246 |
| Targeted shortlist plus 2,500 nodes | 252 | 303 | 299 |

All columns use 312 assignments. The targeted rule gained 34.6 percentage points over the blind engine on accepted lines, with a descriptive 95% interval of 27.7–41.3 points from resampling players. Tightening the first-move and reply quality limits to 90 centipawns leaves 284 successful lines for the targeted shortlist. Its 299 standard passes include 245/255 played moves and 54/57 corrections. The same engine was used to choose and evaluate some moves, with separate searches. The targeted rule mirrors the tactical selection criterion. It is a promising low-cost generator here, with no estimate of yield on arbitrary game positions.

The original 50,000-node searches were reused for identical positions, with fresh searches for new answers. We required a first move within 135 centipawns of the best root evaluation. The best alternative to the attempted action had to score at least −180 for the player. The proposed reply had to score at least −90 for the defender and make the attempt at least 170 centipawns worse for the player than the best alternative. Mate values are engine sentinels and have no material interpretation. At least 103 assignments admitted a passing line with a different first move from the supplied one. We graded the strategies’ submitted lines, so this is a lower bound on ambiguity.

## A stronger test

In 67 retained assignments over 65 distinct boards, two actions reverse their relative merits. Summing the two material penalties and choosing the more dangerous matching solved 67/67. That score conceals a difference. In the 33 assignments where only the primary direction had a direct material or mate witness, the rule managed just 5/33 expected correct branch-and-reply answers in the reverse direction, sharing credit equally among ties.

Return to the same starting position twice, with the two actions named but no proposed defenses. In each direction ask for a playable setup that leaves both actions legal, makes the named one fail, and keeps the other viable. Require an actual continuation. Test each direction separately before revealing either answer.

Checking both supplied first moves with the same 150,000-node criteria left **44 of 67** cases across 42 boards and 21 players. Twenty reverse moves exceeded the 135-centipawn cost limit, two reverse punishments fell below −90 and one position was already worse than −180 for the player. These historical moves can still illustrate contrasts.

For each direction the solver kept setups with at least two pawns of apparent gain against the intended move and no positive gain against the replacement. It abstained when none qualified. We then graded each proposed line at 150,000 nodes, requiring the replacement to be within 90 centipawns of best and the punishment to beat that replacement by at least 170. The material rule solved both directions on 18/44. Adding a 2,500-node search raised the count to 26/44. The latter solved 22/26 with a direct witness on both sides and only 4/18 with a less immediate reverse tactic. This is an exploratory way to separate short tactics from examples that merit further analysis.

## Three ways a grader can mislead

1. **The solver prevents the move outright.** In 162 assignments some legal move made the attempt impossible. Even a simple rule for choosing such moves found a first move within the quality limit on 45 positions. Explain that these are valid ideas in ordinary play and ask for a line where the attempted action can still be played.
2. **The solver wins material only if the opponent cooperates.** With Black intending ...Rc2, the line 21.Bg5? Rc2 22.Bxd8 wins a queen. Black can instead play 21...Qxg5 22.Qxg5 Nxg5, leaving White worse. The initial move costs 495 centipawns at 350,000 nodes. The line 21.Qd1 Rc2 22.Qxc2 works and its first move costs just 23. See case 24/2/42 in the accompanying data.
3. **A greedy reply spoils a good setup.** Consider the position below with Black to move. After 4...Nf6 the intended 5.Ng5 is strong. After 4...Bg4 5.Ng5, taking the knight with 5...Qxg5 evaluates at +400 centipawns for Black. Taking the queen with 5...Bxd1 allows 6.Bxf7+ Kd7 7.Be6+ Ke8 8.Bf7+ and the engine scores the position level. After 4...Na5 5.Ng5, both 5...Nxc4 and 5...Qxg5 work at +405 and +403. The top reply switched between 50,000 and 350,000 nodes. Give credit for either.

```
r1bqkbnr/ppp2ppp/2np4/4p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 3 4
```

**Check the quality of the submitted move on either branch.** The source check always evaluated the hypothetical opponent move. When the actual move was the trap, two supplied answers failed the same 135-centipawn root test at 50,000 nodes. At 350,000 nodes, 9...b5 in case 29/8/19 costs 259 centipawns and 19.c4 in case 39/1/38 costs 275. Across the full set, 55 initial positions already score below −180 for the defender. Describe a playable tactical idea without promising it saves the game.

## Suggested prompt and feedback

> White wants to move the knight from f3 to g5. Play a sound move for Black that still lets White play Ng5. If White goes ahead, show your reply. Then switch sides. What would you play for White instead?

Hide the game continuation until the attempt is complete. Score the first move, the punishment and the player's revised move separately. Check the actual reply supplied, test credible alternatives, and recheck close calls before rejecting an answer. A strong move that blocks the requested action deserves an explanation of the narrower exercise. If an alternative answer meets the same conditions, accept it. A later unseen position would be needed to measure transfer.
