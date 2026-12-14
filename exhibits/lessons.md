# 1 · A lesson that follows the player

[Questions](Questions.pgn) · [Annotated answers](Answers.pgn) · [Contents](README.md)

## Can we keep the rook capture?

Use position 1. This dialogue is an illustration on a composed board.

> **Player**  I wanted to win the queen with my rook. Was that a bad idea?
>
> **Coach**  What did you expect after Rxa7?
>
> **Player**  They take with the bishop and I play Qxa7.
>
> **Coach**  That works if they take. They can also skip the capture and play Re1 mate. Can we get your rook to a7 one move later?
>
> **Player**  Take the queen with mine first?
>
> **Coach**  Try Qxa7 Bxa7 Rxa7. Suppose Black checks on e1 again. Where does your king go?
>
> **Player**  Still mate, surely.
>
> **Coach**  This time Kh2 works. The bishop left b8 to take your queen. It used to guard h2.

The square h2 was empty both times. The player gets to see exactly what changed. Black has 25 legal replies to Qxa7. To answer a challenge to the example, try **Qxa7 Re1+ Rxe1**. The conclusion about h2 depends on the bishop capturing.

A useful test for the coach is to add a white knight on b1. The illustrated bishop line still works. The knight now blocks the rook on a1 and Black can play **Re1#** immediately after Qxa7. Across all 471 structurally valid one-piece additions, the original mate and the full illustration survived together 260 times. In 12 of those positions the proposed repair also allowed immediate mate. The [local rules check](evidence/human-agency/sweep.py) caught all 12. These artificial changes test the explanation. They give no estimate of frequency in games.

## What did you think was forced?

Use positions 2 through 4. After **11.Bxf7+** Black has **Rxf7, Kxf7** and **Kh8**. Listen for the scope of the claim before choosing practice.

| Player's words | Immediate test | Evidence |
|---|---|---|
| “Only the king could take.” | Can another piece take the bishop? | Rxf7 does. |
| “The king had to take.” | Can you answer any other way? | Rxf7 and Kh8 both work legally. |
| “The check had to move the king.” | Can Black leave the king where it is? | Rxf7 leaves it on g8. |
| “I was going to take that rook straight back.” | Play Rxf7 first. Can White capture it? | None of White’s 29 legal moves does. |

Positions 3 and 4 isolate the first two statements. After **7.Bxf7+**, the only difference in piece placement is on e5. A knight there can capture on f7. A pawn there cannot. The king can step to e7 on both boards. In both cases **Kxf7** permits **Qxd8**.

This distinction occurs often in the [January 2013 counts](evidence/personal-protocol/ordinary.json). Of 31,345 direct checks where only the king could take the checking piece, 23,889 allowed the checked side to decline the capture. The remaining 7,456 required the king capture. Those are counts of legal possibilities. The archive gives no account of anyone's thoughts.

### Can an agent choose the right follow-up?

An [18-item worksheet](evidence/personal-protocol/blind/worksheet.md) presents all the statements together, on the same board. Each of four questions occurs three times. Six controls call for no practice offer. The [rubric](evidence/personal-protocol/grading/rubric.md) requires the right question and the right board, including whether the rook has moved.

| Method | Exact choices | Correct active questions | Unwanted offers |
|---|---|---|---|
| First model run | 18/18 | 12/12 | 0/6 |
| Second context, same model | 18/18 | 12/12 | 0/6 |
| Keyword rules | 14/18 | 11/12 | 3/6 |

The rules were written after seeing the worksheet and key. They treated a friend's claim, a retraction and a prediction several moves ahead as requests. They missed a correction about whether the king had to move. The same model saw the same 18 examples in each fresh context. The result establishes feasibility on authored phrases. It leaves spontaneous language and the benefit of interpretation open.

A short menu lets the player choose the question directly. Compare it with an optional agent suggestion by measuring corrections, unwanted offers, skips and time to the relevant board. Keep the actual exercise identical. Score a later first attempt independently.

## How can a good move still allow mate?

Use position 5. In the recorded analysis, Stockfish 18 Lite at depth 14 graded **15…Ba6** a blunder and **16…gxf6** good. After **15…Ba6 16.Nf6+**, all three legal replies allow the same finish.

| Reply | White's next move |
|---|---|
| Bxf6 | Qh7# |
| gxf6 | Qh7# |
| Kh8 | Qh7# |

A direct answer might be “The grade compares your options on this turn. All three allow Qh7 mate. Go back to your bishop move. Can you block the queen’s path from d3 to h7?”

After **15…g6 16.Nf6+ Bxf6**, the pawn on g6 blocks that route. This verifies one threat. It leaves White free to try something stronger. The [earlier decision](evidence/agent-trial/rewind-14.json) and [twelve knight positions](evidence/agent-trial/discovery.json) distinguish four outcomes for the apparently natural pawn capture. In one case the pawn is pinned. In another a second check remains. In eight it may take and every defense permits immediate mate. In two it may take without allowing immediate mate. The board replay checks 32 defenses and 1,277 continuations across those twelve positions.

## What should open the next session?

One model reviewer wrote 50 synthetic choices before seeing the policies. A simple selector respected explicit requests, promises and time limits, then preferred a recent personal game. An adaptive selector could revisit a hinted topic or substitute an explanation after repeated misses. The reviewer judged the policies with their identities concealed.

The two selectors made exactly the same choice **49 times**. The adaptive version matched 43 references, the simple version 42. The sole disagreement followed three misses on distinct rook boards. The reviewer preferred showing a 14-second explanation over offering a 43-second turn. Accept both and the lead disappears. A follow-up version preserved the length and format of the available turn and matched the simple policy throughout. These were proposed durations and editorial judgments.

The [50 cases and scoring code](evidence/one-choice/one-judge/check.py) can be replayed. A reasonable first version would let the player choose a move, ask for the answer or stop. A direct correction should change what the coach asks next.

[Next · Rival explanations](explanations.md)
