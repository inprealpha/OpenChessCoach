# Would you welcome the exchange on d5?

> **Release note.** The publication replaces the original timing keys and long move histories with local labels and [diagrams](records/diagram-cases.jsonl). Before running a case-based analysis, [restore its historical inputs locally](../REPLAY.md#history-dependent-replays).


White found **8.Nd5**. A chess engine likes the move. The next coaching question matters more than the ranking.

> Black has just played **8...Nf6**. Do you want to make taking your knight unattractive, or would you be happy to have a pawn take over d5?

Both intentions make chess sense. They point to different continuations, and both can be tested on a board. These games are real. The questions are proposed teaching examples. No record of the players’ thinking was available.

**Recommendation.** Pilot the ability to test a player's stated plan in post-game review. Start with four to six ordinary engine candidates and test any defense the player asks about explicitly. Keep the more expensive search for plan-specific defenses experimental. The evidence supports a useful analysis tool. Whether it helps a player learn needs a transfer test.

## One position, two good reasons

Replay **1.e4 c5 2.Nc3 d6 3.Nge2 Nc6 4.d4 cxd4 5.Nxd4 e5 6.Ndb5 a6 7.Na3 b5 8.Nd5 Nf6**.

I would look at the black pawns first. They can attack d5 only from c6 or e6. The c-pawn went in the exchange on d4. The e-pawn has passed e6. A chase by a straight pawn push is gone. The remaining exception is specific. Black could bring the f7-pawn to e6 by capture if White put something there.

**If the player wants to discourage an exchange**, test the move from the game, **9.Bg5**. Ask what the f6-knight was shielding. **9...Nxd5 10.Bxd8** lets White take the queen. Following the recapture plan by habit would be costly here. After **10.exd5** the queen can take the bishop with **10...Qxg5**. In the game Black first moved the queen with **9...Qa5+**. The engine preferred **9...Be7**.

**If a protected pawn would do the job**, turn to the other knight on a3. What if Black pushes **...b4**? Both **9.c3** and **9.c4** free c2 for a retreat. Only **9.c4** also adds a second pawn defender to d5. Now **9...Nxd5 10.exd5** puts a protected pawn on d5 and attacks the other black knight on c6. If Black instead plays **9...b4**, White can use **10.Nc2**.

The distinction survives a demanding check. After **8...Nf6**, none of White's 41 legal moves guarantees that the *same* knight survives Black's next move against every legal capture. Thirty-three moves work if White accepts an immediate recapture from e4. Yet the legal **...Nxd5** after **Bg5** is an expensive choice. At 1,048,576 nodes per search, Stockfish put White at +0.27 with Black free to choose and +5.25 with Black taking. After **c4**, the corresponding estimates were +0.50 and +0.47, too close to distinguish. A legal possibility and a sensible choice answer different questions.

### A transfer test with just one pawn changed

Keep **6.Ndb5 a6 7.Na3 b5** and ask what happens to **8.Nd5** if Black changes the fifth move. Have the player predict before revealing the right column.

| Black's fifth move | Where the e-pawn stands | Black's pawn resource after Nd5 |
|---|---|---|
| 5...b6 | e7 | **...e6** can chase the knight. The b-pawn took two single steps to b5. |
| 5...e6 | e6 | **...exd5** takes it. White's **exd5** would trade a knight for a pawn. |
| 5...e5, played | e5 | No straight pawn chase. Ask which pieces can contest the square. |

The same script generates all three histories legally. Every other piece finishes on the same square. The engine preferred **8.Nd5** in the game and **8.Nab1** in both alternatives. The gap was 0.62 pawns with the e-pawn on e7 and 2.82 with it on e6. White can recapture on d5 in the game and in the e6 version. What the player gives up has changed. [Full dialogue and checks](LESSON.md).

## When the player corrects the question

After **1.d4 d5 2.Nc3 c6 3.Bf4 Nd7 4.e4 dxe4 5.Nxe4 Nb6**, suppose Black meant to develop next. Does the g8-knight have to move, or would another minor piece count?

The game continued **6.Nf3 Bf5**. **6...Nf6** was also reasonable. Now test **6.Qe2** instead. **6...Nf6 7.Nd6+** vacates e4, uncovering a pin on the e7-pawn. **...exd6** is illegal. The d6-knight attacks the king and the bishop on c8. The g8-knight’s other move, **6...Nh6**, permits the same check. There the engine prefers an even simpler reply, **7.Bxh6**.

If Black wants to develop *any minor piece*, **6...Be6** moves the bishop away and blocks the line from queen to king. **7.Nd6+ exd6** is legal again. The student's correction changes what the engine should test. In this case ordinary MultiPV already contained **Qe2**. The useful extra work was comparing the student's two intentions against it. [Replay the timing test](TIMING.md).

## Where the language model belongs

The alternative prototype is a local command-line service. It needs a legal game prefix, the proposal and a concrete condition. For a player who says “only if they push ...b4,” preserve that condition. For an unspecified intention, offer a short contrast such as keeping the knight versus permitting a recapture. Do not infer a private motive from a move.

1. **The language model clarifies the question.** It selects a testable next step, a named opposing reply if any, a deadline and an acceptable fallback. A player correction replaces that interpretation.
2. **The rules code checks the claim.** It replays the history, enumerates legal choices, proves limited geometric statements and looks for controlled legal alternatives. It can do this offline without an engine.
3. **The engine compares two choices on the same board.** How good is the best continuation that carries out the student's idea? How good is the best continuation that abandons it? A separate ordinary search checks the value of the initial proposal.
4. **The coach teaches one distinction.** Show a concrete counterexample, let the player predict an answer, then reveal one branch. Keep chess facts tied to the returned move paths. If a premise is wrong, correct that premise before extending the analysis.

The prototype requires no language model, network service or player profile. It tests the evidence service. Language interpretation, assembly of free-form answers and learner outcomes remain untested.

## A permanent statement deserves a proof

We tested a literal question about 379 quiet advanced knight placements. Could an opposing pawn ever take the knight while it stayed on that square? The rules code found **332 complete legal captures** within nine plies and proved that the other **47** could never happen. These examples came from the same 256 games and include related positions. Outside this sample the bounded search may return “unknown.”

The distinction matters. In 197 cases no pawn challenge was available immediately. In 150 of those a legal sequence still allowed a pawn to take the knight later. Even the stronger shortcut of looking for a pawn already on the right file would have missed 22 captures. Some examples require terrible play. They disprove an absolute statement and should be kept separate from advice about likely play.

## How often did the extra search help?

The screen found 815 supported questions among 6,268 eligible turns across 256 public rapid games. We selected at most one per game, leaving 205 questions. In 149 cases a defense could make the proposed next step unavailable or at least half a pawn worse than the normal guarantee. The defense itself could cost at most half a pawn if the player adapted. This test searched all 7,093 legal replies. This is a conditional test of a hypothetical plan. It says nothing about how many players made errors.

| Initial method | Warnings proposed | Cited reply still worked at eight times the search budget |
|---|---:|---:|
| Single ordinary variation plus the plan test | 94 | 80 |
| Four ordinary variations plus the plan test | 122 | 111 |
| Four replies selected partly for how they challenge the plan | 140 | 119 |
| Six ordinary variations, added as a follow-up comparison | 135 | 122 |
| Every legal reply tested at the first budget | 145 | 126 |

The plan-aware shortlist recovered eight more of the 149 relevant cases than MultiPV4. Its advantage was uncertain, with a paired 95% interval from −0.7 to +11.4 percentage points. It also proposed more warnings that failed the deeper check. Ordinary six recovered three more cases than the plan-aware approach and took less time at the median in a 40-case timing check. The difference in recovery was inconclusive.

Only **28 of 205** cases yielded the same pair of quiet, comparably strong replies with sharply different plan costs at both search budgets.

For an initial release, use verified facts and explicit branch comparisons. Recheck a high-stakes claim before showing it. Allow the coach to say the search was inconclusive. Reserve the legal sibling exercise for cases where the change actually matters. The [proposed transfer study](METHODS.md#how-to-test-transfer) checks whether a player can recognize when the principle stops applying on an unseen board.

## Run the alternative prototype

Use Python 3.10 or later. These commands exercise the exact legal checks and the live comparison from the first lesson.

```sh
python -m pip install -r requirements.txt
python src/test_plan.py
python src/ask.py --history "e4 c5 Nc3 d6 Nge2 Nc6 d4 cxd4 Nxd4 e5 Ndb5 a6 Na3 b5" \
    --played Nd5 --hold d5 --backup e4 --related --challenge --mode facts

python src/ask.py --history "e4 c5 Nc3 d6 Nge2 Nc6 d4 cxd4 Nxd4 e5 Ndb5 a6 Na3 b5" \
    --played Nd5 --hold d5 --backup e4 --after Nf6 --test Bg5 c4 --mode facts
```

For fresh numerical estimates, install Stockfish locally and set `STOCKFISH` to its executable path. Use `--mode ordinary` for four engine replies, `--mode ordinary --lines 6` for six, or `--mode full --nodes 65536` for a more expensive check. The second command tests only the named reply in either mode. Stored results are included for offline replay. See [methods and reproduction](METHODS.md), [results and limits](RESULTS.md) and the [analysis design](DESIGN.md).
