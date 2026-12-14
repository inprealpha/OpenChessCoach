# A good first move can hide a better lesson

**Give the player their idea back. Change the opponent's reply and ask them to finish it.** An attacked piece is a useful test because sometimes the right response is to move it, and sometimes the opponent just abandoned an important defense. Let the player make any legal move. Then check how well the actual move works.

[Play the first two diagrams](two-queens.pgn) · [Keep a fresh pair for later](fork-study.pgn) · [Read the coach's script and answers](lesson.md)

## Why the second decision matters

White's knight attacks a queen on c6. If the queen retreats to b6, it attacks the knight back. The player can move the knight and retain a substantial advantage, or exploit the lost defender to mate in two. If the queen instead goes to a4 it still attacks the knight, but it also covers the mating square. The same attempted sacrifice now loses. In both positions the original Maia-1500 network favors the same knight move.

A coach could ask someone who played that knight move in both positions, “You found a strong move twice. In which position can you finish the game now?” Credit the resource they did find. Count the next attempt as prompted. The two compositions are reachable from normal starting positions. Their purpose is to test discrimination. They supply no evidence about a particular player's habits.

## How often does this arise in real games?

We tested **212 public account histories, 4,170 games and 18,619 decisions**. A noncapturing move that gave no check directly attacked a knight, bishop, rook or queen, and the player could either move that piece or use another one. We took the first ten games for each account and compared them with five to ten later games after at least a day. The decision rule used the board before the response. Of the 4,170 games, 4,008 supplied at least one eligible board.

On 4,397 of 9,102 later decisions, Stockfish separated the two groups of moves by at least 120 centipawns. The player chose the weaker group 493 times. Three findings change the lesson.

* **The direction matters.** When playing elsewhere was better, the player still moved the target on 265 of 1,451 occasions (18.3%). When moving it was better, the player chose another piece on 228 of 2,946 (7.7%). These different positions need not be equally difficult.
* **Ask for a move.** Among 1,070 losses of at least 120 centipawns on those 4,397 boards, 597 occurred after the player chose the better group but played a poor move within it. The other 473 involved choosing the weaker group. A yes-or-no question about saving a piece would miss more than half of the flagged mistakes.
* **Check what the player still has.** Of 1,676 large losses on all later boards, 590 occurred when the player started below −200 centipawns or still stood above +200 afterward. An exact conversion and a defensible continuation are different achievements.

Why do the two counts of weaker choices differ? In 20 of the 493 cases the separate evaluation of the recorded move put its loss below 120 centipawns. Twelve involved moving the target and eight involved playing elsewhere. A search for the best move in a group and a search for the recorded move can disagree at a limited budget. The other 473 meet both thresholds.

There were 4,334 later cases where the previous move cost at most 60 centipawns and the new position evaluated within four pawns of equal. The next move still cost at least 120 centipawns on 706 occasions. Restricting attention to the preceding move would miss these follow-up decisions.

These are screening scores. At six times the search budget, 250 of 306 initial large-loss flags survived in a sample of 1,800 boards. The two searches agreed on which group was better by at least 120 centipawns, or that neither was, in 1,619 cases. Among 94 later decisions that met both the gap and loss thresholds in the deeper audit, 50 still involved a poor move within the better group. Recheck a candidate before presenting it as a lesson.

## Does the player's history improve prediction?

We fitted the context model on other accounts' earlier games. It uses both players' ratings, time control, position, legal choices, Stockfish evaluations and original Maia probabilities. For the held-out player, a small adjustment reflects how often they took a particular action or made a mistake compared with that model in their own first ten games.

Positive numbers below mean the adjustment improved average log loss. Each account receives equal weight. The intervals resample accounts. All four include zero.

| Prediction for a later position | Decisions | Gain in nats | 95% interval |
|---|---:|---:|---:|
| Moves the attacked piece | 9,102 | −0.00125 | −0.00296 to +0.00044 |
| Loses at least 120 centipawns | 9,102 | −0.00111 | −0.00283 to +0.00056 |
| Chooses the weaker group, using their previous errors | 4,397 | +0.00023 | −0.00109 to +0.00156 |
| Chooses the weaker group, using their tendency to move a target | 4,397 | −0.00147 | −0.00341 to +0.00035 |

**The large gain came from the current position.** Adding Maia features to the rating, board and engine model lowered log loss for predicting weaker-group choices from 0.32155 to 0.26465, a gain of 0.05690 (95% interval 0.04671 to 0.06748). Using the player's own previous errors then lowered it to 0.26442. Borrowing a nearby-rated player's correction made it worse. The own-history advantage over a borrowed history was +0.00164, with an exploratory interval of +0.00017 to +0.00313. This last comparison can look encouraging even when the plain context model performs just as well. At a 200-centipawn cutoff or on new opening codes, the small gain over context disappeared.

A general correction that simply raises all of a player's risk scores cannot reorder their exercises. A correction based on move preference can change the ranking by favoring one type of error over the opposite type. Asked to select one later decision per account with the highest predicted risk of a weaker-group choice, it changed 17 selections and retrieved 97 actual errors against 95 using context alone. The difference of 0.9 percentage points had a 95% interval from −2.4 to +4.2 points. Retrieval is a test of where to look, with no training outcome recorded.

## Where private games run short

We also looked for two real decisions from the same player. The earlier and later positions had to come from different opening codes, require opposite responses and satisfy the narrower continuation conditions above. This is an exploratory supply count. The positions can involve different tactics.

| Successive requirements | Accounts with a pair | With an earlier weaker-group choice |
|---|---:|---:|
| Opposite better responses | 211 | 126 |
| Same type of piece attacked | 207 | 89 |
| Same type of attacker as well | 143 | 36 |
| Maia gives the weaker group at least 15% probability in each | 25 | 8 |
| All criteria survive a sixfold increase in search | 14 | 4 |

These tests use both blocks of a completed history. They estimate what can be found in an archive. They do not measure how long a learner would wait or how often they would return. One approach is to start with a real decision and compose a verified contrast when another private example is unavailable. Clearly distinguish that new board from the game.

## A decision for the coach

Use previous play to find a question worth asking. **Hold off on telling someone they habitually mishandle attacked pieces.** The median earlier history has 44 opportunities and 21 large-gap choices. A player's strong response on one of those boards can be as valuable a starting point as an error. Test the counterexample, give credit for other sound moves and leave unevaluated alternatives open.

A next experiment would randomize the second question after the same initial review. One group gets a matched reversal, the other an equal-time continuation with the same answer direction. Before giving feedback, reserve a different position and assess the first unaided move several days later. Mix in trials where the earlier answer remains right. Separately track future game opportunities with a fixed rule and no hints. Count absences and skipped answers, and compare groups as assigned. This can distinguish a useful lesson from recognition of an exercise format.

[Methods, limits and inputs](methods.md) · [Aggregate results](results.json) · [Run the reduced checks](check.py) · [Rebuild from the original CSV](rebuild.py)
