# Would you welcome the exchange on d5?

The recorded game reached this position after **1.e4 c5 2.Nc3 d6 3.Nge2 Nc6 4.d4 cxd4 5.Nxd4 e5 6.Ndb5 a6 7.Na3 b5**. White played **8.Nd5 Nf6 9.Bg5**. The player's reasoning is unknown. The following is a proposed coaching exchange, with different continuations depending on what the player says.

## Ask first

If the player has already explained a plan, start there. Otherwise ask what they hoped would happen after **...Nf6**. For a direct question about why **Nd5** works, give the short answer upfront. Black has lost the ordinary pawn chase and exchanging a piece on d5 can give White a useful central pawn.

> You put a knight on d5. Where would a black pawn have to stand to attack it?

Wait for a prediction. If the player names c6 or e6, ask how a pawn could get there. If the player is stuck, show those two squares and let them trace the pawns.

> The c-pawn disappeared in the exchange on d4. The e-pawn has already passed e6. Black has no pawn push that can chase this knight. There’s a small exception worth remembering. If you ever offer a capture on e6, the f7-pawn could take there.
>
> Now Black plays **8...Nf6**. Would you like to discourage an exchange, or would you welcome it if a pawn took over d5?

## If they want the knight to stay

> Let’s test your **9.Bg5**. Suppose Black takes the knight anyway. What did the f6-knight stop shielding?

After a prediction, show **9...Nxd5 10.Bxd8**. The bishop can take Black’s queen. The pin is relative. Taking on d5 is legal and expensive. Ask how Black could undo it before taking. In the game Black moved the queen with check, **9...Qa5+ 10.Bd2**. **9...Be7** is another way to block the bishop’s line to the queen.

If the player says Black can never take the knight, return to **9...Nxd5**. Ask them to distinguish an illegal move from a bad bargain. Then reverse the question.

> You could still recapture with the e-pawn. What would Black take next?

After **10.exd5**, **10...Qxg5** takes the bishop. The search favors **10.Bxd8** by almost seven pawns over that automatic recapture. A sound plan can contain a condition under which it should be dropped. Even **9...Qa5+** does not solve every problem. In the game **10.Bd2** met the check and attacked the queen on a5. Now **10...Nxd5 11.Bxa5** would lose it there instead.

## If they want to keep a foothold on d5

> I’d look at your *other* knight. If Black pushes **...b4**, you might want an escape for your knight on a3. Which pawn can open c2 for it while giving d5 a second defender?

Both **9.c3** and **9.c4** clear c2. Only **9.c4** adds a second pawn defender to d5. Show just the line the player wants to challenge.

* **9...Nxd5 10.exd5** leaves the d5-pawn protected by c4 and attacking the other knight on c6. Black can answer **10...Nd4**. White also has the legal recaptures **10.cxd5** and **10.Qxd5**.
* **9...b4 10.Nc2** uses the escape. Black can try **10...Nxe4**. The c4-pawn still protects d5.
* **9...bxc4** removes one defender, leaving e4. Black can choose to play away from d5.

A player may care more about something else, such as development or king safety. In that case drop this proposed explanation and ask which follow-up they wanted. Never treat a move as evidence of a single intention.

## Transfer without a fabricated position

Replay the same legal moves, changing only **5...e5** to **5...e6**. Before revealing a line, ask whether the same plan works. The two boards differ only in the e-pawn's location. The repeated moves are a controlled exercise, with no claim that both players would choose them.

> You can still answer **8...exd5** with **9.exd5**. So what changed about the exchange?

White would give up a knight for a pawn. The legal recapture alone says nothing about the value of the trade. For a second test, use **5...b6** instead. Keep **6.Ndb5 a6 7.Na3 b5**. The b-pawn has taken two single steps to reach b5. Once again only the e-pawn differs on the board. It remains on e7. It cannot take the knight on d5 immediately, but **8...e6** attacks it. This distinguishes a present attack, a future push and an attack requiring a capture onto a new file.

## Why the coach can say this

| Question | Verified scope |
|---|---|
| Can a pawn ever attack d5? | From the game position after 8.Nd5 the only remaining geometric path is f7 to e6 by capture. No other Black pawn can reach c6 or e6 even if all obstacles disappear. After the legal alternative 8...f5, no Black pawn has any such path. |
| Can White guarantee the very same knight survives the next Black move after 8...Nf6? | None of White's 41 legal choices preserves it against every legal capture. This includes bad captures. |
| Can White permit a recapture instead? | 33 of the 41 preserve the knight or keep an immediate e4-pawn recapture legal if taken. The test ends at that first recapture. |
| Which choices clear c2 for the a3-knight after ...b4? | Only c3 and c4. Only c4 also leaves two pawns defending d5. All 35 Black replies to c4 leave at least one of these pawns attacking d5. |
| Does an actual capture make sense for Black? | Relative to the engine's unrestricted choice after Bg5, taking gives White about five pawns more in evaluation. After c4 the two scores are within search noise. |
| Did the player intend either plan? | Unknown. Ask. |

A concrete counterexample to “no black pawn can ever attack d5” is **8...Be6 9.f4 Nf6 10.f5 h6 11.fxe6 fxe6**. This legal sequence needs help from White. It demonstrates a route without recommending the play. The automatic `--challenge` test finds a shorter route by offering a queen on e6. Keep that one for checking the claim. A pawn-for-pawn route is easier to teach.

The following are **estimates in centipawns from White's side**, with a fresh Stockfish 17.1 search of 1,048,576 nodes per entry. Each restricted score comes from a separate search. Small differences, including a restricted result slightly exceeding the unrestricted score, are normal search noise.

| Position | Unrestricted search | Specified choices |
|---|---|---|
| Recorded position after 7...b5 | +49, Nd5 | Nd5 +48 |
| Single-pawn twin after 5...b6 and the same later moves | −55, Nab1 | Nd5 −117 |
| Single-pawn twin after 5...e6 and the same later moves | −77, Nab1 | Nd5 −359 |
| After 8.Nd5 Nf6 | +47, c4 | c4 +49, c3 +30, Bg5 +23 |
| After 9.Bg5 | +27, Be7 | Nxd5 +525, Qa5+ +83 |
| After 9.Bg5 Nxd5 | +513, Bxd8 | Bxd8 +531, exd5 −161 |
| After 9.Bg5 Qa5+ 10.Bd2 | +72, Qd8 | Nxd5 +466 |
| After 9.c4 | +50, b4 | Nxd5 +47, bxc4 +71 |
| After 9.c4 Nxd5 | +53, exd5 | exd5 +46, cxd5 +35, Qxd5 +27 |

The e7 exercise highlights the distinction between a chase and a lost piece. At the highest budget the line began **8.Nd5 e6 9.Nf4**. The knight has to be reconsidered. In a separate 65,536-node comparison after **...e6**, the best continuation leaving it on d5 trailed adapting by 138 cp. The original landing's gap to the best choice also varied with budget, from 30 cp at 65,536 nodes to 62 cp at 1,048,576.

The score gap after Bg5 survives the smaller 262,144-node search. At only 8,192 nodes per reply group, the c4 comparison was unstable. The exact geometric checks are independent of search depth. This example establishes feasibility. No learning outcome was measured.

For the legal checks run `python src/study.py --logic`. For stored searches run `python src/study.py` and `python src/deterrence.py`. Both also support `--run` with a local engine.
