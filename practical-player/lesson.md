# Can you finish the move you started?

A player made a good move. Their opponent chose a quiet reply. Reviewing the largest evaluation swing would skip the move the player most wants to understand. Can they rely on their idea the next time someone pushes back?

**Try the [first pair of boards](two-queens.pgn) before reading on.** Each PGN contains two playable positions followed by a review. Advance to White's second turn in each of the first two games. Commit to both answers before opening the third game. A second [endgame pair](fork-study.pgn) is available for a later visit. These are original compositions. Short cooperative games in the check scripts establish that the diagrams can be reached legally. Those games are constructions, with no claims about normal play.

## A good move that passes up mate

White has a knight on f3 and a queen and rook lined up on the e-file. Black's queen on c6 defends e8. After **1.Nd4** the knight attacks the queen.

| Black's reply | What happens to the knight? | White's opportunity |
|---|---|---|
| 1...Qb6 | The queen attacks it from b6. | **2.Qe8+** forces 2...Rxe8 3.Rxe8#. No other move forces mate within two. |
| 1...Qa4 | The queen attacks it from a4. | **2.Nf5** moves the knight and attacks the bishop. The queen on a4 still guards e8 along b5, c6 and d7. Now 2.Qe8+ Rxe8 3.Rxe8+ Qxe8 leaves Black with the only queen. |

The same **2.Nf5** in the first position still scores +1.90 pawns for White in a fixed search. Treating the move as a disaster would give bad feedback. The player may have considered the sacrifice and preferred a line they could verify. Ask, “What did you have in mind after Black moved the queen?” If they chose Nf5 twice, the board gives the coach a precise follow-up.

> Nf5 gives you a strong position. In one of these diagrams you can finish in two moves. Which one?

That is a hint. Store an answer after it separately. If the player offers the sacrifice twice, give them Black after the apparent mate and let them take the rook. If they find both ideas unaided, let them move on. A correct move with no explanation is still a correct move.

A solver can check the first claim by enumerating every legal first move and every defense. In the second position a single legal defense disproves the same mating line. A search under a finite budget supplies the estimates for other moves. Keep these kinds of evidence distinct.

## A fresh decision for next time

On another day, before a recap, give one of the [endgame positions](fork-study.pgn). The queen has left h6. This time the rook on d3 is under attack. Let the player move freely. The second form is useful for a contrast after commitment. Seeing an answer on the first form can cue the second.

| Black's reply after 1.Ng4 | What changes? | A verified continuation |
|---|---|---|
| 1...Qa6 | The queen covers f6 from across the sixth rank. | **2.Rd2** holds. So does **2.Rd8+**. The forcing try 2.Nf6+ fails to 2...Qxf6. |
| 1...Qh7 | The queen can itself be forked. | **2.Nf6+** leaves exactly three legal replies. White takes the queen on h7 after every one, including 2...Kg7 3.Nxh7 Kxh7. |

In both examples, moving an attacked piece is sometimes a good idea. The useful question is “What did their last move stop defending?” The second challenge changes the pieces, squares and tactic. Both still use a queen retreat. A successful answer demonstrates performance on that prompt. To assess a broader ability, reserve another board with a different trigger and observe later opportunities before offering a cue.

## What the coach would do

1. **Start with the player's own choice.** After a completed game, invite them to replay a move they liked or doubted. Consider two plausible first moves close in engine value. Do not force a choice between them if the player has a third. Here 1.Nd4 and 1.Ne5 scored +7 and +17 centipawns respectively under separate fixed searches.
2. **Let the opponent push back.** Pick a legal reply that asks a concrete question, then one that reverses the answer. The most likely reply, the most testing defense and a useful lesson can be different moves. Present the imagined reply as a challenge. For a real game, retain which reply actually occurred.
3. **Score the second decision independently.** If a player can show the necessary reply, preserve their original idea as a strength. If they cannot, rehearse the continuation or compare a second viable plan. A candidate getting through one branch confers no guarantee against other replies.
4. **Use a correction to choose the next question.** If they can refute their own move as Black, later test whether they notice the defense before committing as White. If they cannot find the defense even as Black, practice the concrete line first. The same response can have several explanations. Let the player correct the interpretation or skip.
5. **Keep the evidence small.** A position, a first answer, whether a hint preceded it and a later unaided answer can guide the next visit. Neither a model prior nor an unplayed move in the game establishes what someone knew. Retire a tentative lesson after successful uncued decisions. Reopen it when a different relevant case appears.

Give the language model the two verified continuations, the player's words and a record of which moves were prompted. It can ask the next question or name a difference between the boards. The chess program checks every move, defender and score before display. If the player proposes an answer outside the searches, analyze it separately or leave it ungraded.

This can be offered as one brief postgame choice. Use it in a private study or against a practice engine. Advice during an ongoing competitive game is outside this design.

## How the engines contribute

Original Maia-1500 gives Nf5 the highest move probability on both diagrams, 59.1% after Qb6 and 45.5% after Qa4. It gives the mate starter only 1.8% after Qb6. The probabilities of Black playing Qb6 and Qa4 after Nd4 are 10.5% and 5.8%. The separate Qh7 exercise is a deliberately chosen challenge with 1.85% model probability. These are outputs of a population model from the setup diagram and subsequent moves. The actual frequencies and calibration for an individual remain unmeasured. With the constructed move histories supplied, the two Nf5 probabilities become 60.3% and 44.6%.

Stockfish 17.1 used one thread, an 8 MiB hash and a fresh 450,000-node budget per search. Evaluations are from White's perspective. The engine can prefer nearby alternatives at other budgets. In the endgame, separate searches restricted to rook moves and all other moves give +3 and −217 centipawns after Qa6, then +77 and +817 after Qh7. This is a useful contrast even when several rook moves are reasonable.

[First pair evidence](pair.json) · [Endgame evidence](transfer.json) · [Reproduction notes](methods.md)
