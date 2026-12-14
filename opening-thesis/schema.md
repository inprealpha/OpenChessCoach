# Offline data contract

`deck.json` is the compact content file. A card’s `prefix` is a UCI move array from the standard initial position, ending just before the opponent chooses one of two different legal replies. The card’s `side` and `turn` refer to the learner’s next decision. Build both boards independently from the prefix. The two board positions must never be reached by chaining the opponent’s replies.

| Branch | Append these UCI moves to the prefix |
|---|---|
| Familiar | `usualReply`, then `habit` |
| Changed | `changedReply`, then the same `habit`, then `counter` |
| Adjustment | `changedReply`, then `adjustment` |

Each direction states what to compare, why, and which move to consider instead. A two-way card contains two reciprocal directions. The viable action on one side becomes the action under pressure on the other. Use the direction supported by this player’s history. For a one-way card, no claim is made that the adjustment fails in the familiar position.

The `question` can precede play. Hold back `cue`, `why` and `adjust` until after the player has considered the position. `pressure` is a mechanism label. It carries no score and does not prove a piece is permanently lost.

`otherSound` contains some independently checked alternatives at the changed board. `otherCounters`, when present, includes the top search reply if the selected counter differs. Neither array is an exhaustive list of acceptable play. Do not reject an unlisted move solely because it is absent. When provided, `sharedAlternative` is one independently checked move that works in both positions. It can make practice simpler for a player who prefers a common plan.

Optional `example` arrays begin immediately **after** the learner’s move in the corresponding branch. For `afterHabit` the first move is the counter itself. `afterUsual` follows the familiar reply and habit. `afterAdjustment` follows the changed reply and adjustment. Each is a verified prefix of a depth-22 principal variation. The opponent can choose other continuations.

`counts` contains early January CC0 population support in games. `parent` counts the exact prefix. `usual` and `changed` count each reply. `usualMove` and `changedMove` count the corresponding reply followed by the habitual move. `observedReply` counts the full changed branch including the suggested counter. Zero observations never authorize “your opponent will play this.” None of these counts belongs to an individual player.

`proofs.json` is separate from the compact deck. It contains the seven depth-22 searches per direction, raw root and successor scores, legal principal variations in SAN and UCI, and fixed-node checks. Scores use the side to move at each FEN. A root-versus-child gap is the sum of those two scores. Separate searches can produce small negative gaps. Winning-chance loss is clamped at zero and a top move has zero loss.

`probes.json` holds two optional follow-up decisions outside the deck and its coverage estimates. Their `position` already includes the changed opponent reply. The first compared move has an immediate counter, the second is the checked adjustment. The text is feedback that can reveal the cue.

The optional `sharedAlternative` field belongs to the **card**. It contains a single UCI string also present in both directions’ `otherSound` arrays. The two interrupted habits and the selected adjustments remain unchanged. A common third move can help someone keep a simple plan.

The numerical winning-chance convention is tanh(0.00368208 × cp ÷ 2), clamping centipawns to ±1,000. Its range is from −1 to +1. A loss on this scale is a difference between two evaluations with the same point of view. It is neither a percent chance of losing the game nor a personalized estimate.

For each board, build the same legal position from the initial board. When comparing to an actual game, use piece placement, side to move, castling rights and legal en passant status. The compact test ignored half-move and full-move clocks and counted each board at most once per game.


`witnesses.json` stores the independent successors after each counter, adjustment and listed extra choice. It also stores the full sequence of seven positions starting immediately after 4.c3 in the Italian example. Positive raw gaps mean a less favorable result for the learner. The reference orientation is always explicit. Child scores at an odd ply separation have the opposite point of view.

`stress.json` holds two-million-node searches in a table indexed by FEN. Each case references its source and, where searched, its child. The original counter was ranked first in all 23 directions. Its gap is zero by the top-move convention. The explicit after-counter evaluations at the original budgets live in `witnesses.json`. The [supplementary review](review.json) states exactly which classes were rechecked.
