# 2 · Rival explanations for a missed pin

[Questions](Questions.pgn) · [Annotated answers](Answers.pgn) · [Contents](README.md)

After **1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Nd7 5.Qe2 Ngf6** the knight can play **6.Nd6#**. The e7 pawn cannot take because the queen on e2 would check the king on e8. Change only **5.Qe2** to **5.Bd3** and the same knight move gives check, with **…exd6** available.

A correct knight move could follow from calculating the reply or from trying every knight check. Both explanations predict the same move on the first board. Ask something that distinguishes them.

## Two answers that point in different directions

The player in this example is a script. It begins with “I miss pins.” Try positions 9 and 10 before looking at the last two columns.

| Position | What would change? | If the player disregards all pins | If the player keeps the previous pin status | Legal answer |
|---|---|---|---|---|
| 9 · After …gxf6 can the knight on g4 take f6? | The g7 pawn leaves the file. The queen on g8 now pins the knight to g1. | Yes | Yes | No |
| 10 · After Qxf4 can the g5 pawn take f4? | The white queen leaves g3. The pawn can move without exposing the king on g6. | Yes | No | Yes |

The second answer separates these explanations. In the [scripted exchange](evidence/rivals/results.json), the player missed all six positions where the pin changed and answered both unchanged controls correctly. The coach reserved eight more questions before reporting the pattern. A useful response after those eight might be “On the new boards your answer matched the earlier pin every time. Want to try looking at the board after the move?”

An explicit self-report can help choose a question. The prototype gives it at most a 1.5-fold multiplier for that purpose and ignores it when deciding whether to report a pattern. Only fresh, unassisted answers enter the main estimate. A hint, a skip and a historical move each carry different information.

## When the richer model helped

The [experiment](evidence/rivals/simulate.py) uses 240 public positions, with 144 available to ask about and 96 held out. Each of six scripts followed one rule that the model could represent. Each ran 48 times with a randomly chosen 6–20% answer error rate. After eight questions the coach predicted yes or no on the held-out positions. Brier loss is the average squared difference between the predicted probability and the observed answer. Smaller is better.

| Method | Brier loss |
|---|---|
| Always assume 80% correctness | 0.21099 |
| Initial mixture of explanations | 0.19412 |
| Four similar positions | 0.15198 |
| Accuracy by motif | 0.14629 |
| Rival explanations after random questions | 0.15057 |
| Rival explanations after deliberately chosen questions | 0.12440 |

All rows except the random-question comparison use the same selected observations or an unchanged forecast. The selector looks for boards where the possible rules disagree, then checks unchanged positions. The difference against random questions was −0.02616, with a paired 95% interval of −0.03126 to −0.02062 across simulated runs. The scripts were designed around those rules. Reusing the same 96 boards limits what the interval describes.

## What broke the inference

**A changing rule.** Two other scripts switched their rule by side or defender type. After twelve targeted questions, the rival model scored 0.21772. Four similar examples scored 0.19861 and the original mixture 0.19146. An [exploratory revision](evidence/rivals/scope.py) allowed separate rules by context. With new seeds it helped on the two known switches. On other switches by board region or game phase its loss was 0.18409, close to the original mixture at 0.18434.

**A change over time.** Give the coach 20 early answers, wait 42 simulated days and add four fresh answers. When the script changed to correct legal reasoning, keeping full weight on the old answers scored 0.26360, a 14-day half-life scored 0.13494 and a reset scored 0.13086. When the old rule persisted the respective scores were 0.11497, 0.15333 and 0.17107. These assumptions cannot choose a universal expiry period.

**A finding with too broad a scope.** Across 192 scripts that persisted with the old board and 192 that switched by context, an immediate decision after 20 targeted questions identified 85 persistent cases and generalized too broadly seven times. A twelve-question screen and eight fresh checks identified 98 and generalized too broadly zero times. Simpler fresh checks without balancing by color and defender type identified 101 and also made zero such errors. The procedures used different decision thresholds. Roughly half the persistent cases went unreported.

The [historical recapture comparison](memory.md) has a different target. It measures actual moves. No historical participant answered the pin questions. The available evidence supports keeping explanations provisional and giving the player an easy way to correct or retire one.

[Next · Where history earns its keep](memory.md)
