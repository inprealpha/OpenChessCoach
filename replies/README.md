# Would you still play it?

Let the player try a move. Switch the opponent’s reply and ask **“Would you keep your move or change it?”** Keep both lines available to inspect. Ask for one move that works twice only when you can show what it accomplishes.

## A pin worth repeating?

```
r1b3k1/pppq1rpp/2n5/2R5/3Pp3/4B3/1P3PPP/3Q1RK1 w - - 4 18
```

After **18.Qe2**, the saved line showed **18...Nxd4**. A fresh search preferred **18...Qd6**. Which reply attacks White’s queen? Can the queen pin the f7-rook to the king on g8 in both positions?

Only **19.Qc4** pins the rook. Trace c4–d5–e6–f7–g8. After **...Nxd4**, the queen escapes the knight’s attack and attacks the knight. After **...Qd6**, the queen protects White’s pawn on d4. Of these two replies, only **...Qd6** permits the fresh line’s **19.d5**. White is still much worse.

Now try **18...b6**. The pin still works. Is it worth making? The b-pawn attacks the rook on c5. **19.Qc4 bxc5 20.Qxc5** costs White a rook for a pawn. Consider **19.Rh5**.

| Black’s move | Legal White moves | Before White chooses | After 19.Qc4 |
|---|---:|---:|---:|
| Nxd4 | 44 | −4.09 | −4.18 |
| Qd6 | 43 | −4.48 | −4.58 |
| b6 | 43 | −4.43 | −6.89 |

These are separate Stockfish 17.1 estimates in pawns for White at 1,048,576 nodes per board. The original replies came from Stockfish 18 lite at depth 10. At depth 18 it preferred **18.Qc2** and, given **18.Qe2**, **...b6**.

## Same square, different defender

```
4r1k1/1R3p1p/3r3n/3p2p1/5P1q/P1Q1P2P/1P3PK1/1B1R4 w - - 0 35
```

The saved line went **35.Qd4 g4 36.Rh1**. What if a knight lands on g4 instead? If Black takes f2, can White’s king take the queen?

- **35...g4 36.Rh1 Qxf2+** leaves one reply, **37.Kxf2**.
- **35...Ng4 36.Rh1 Qxf2#** leaves none. The knight guards f2. Try **36.Bxh7+ Qxh7 37.hxg4** instead.

## When both searches agree

```
r1b1kb1r/2q2ppp/2N1pn2/2pp4/4P3/1RN5/P4PPP/3QKB1R b Kkq - 0 14
```

After **14...c4**, both searches showed **15.exd5 cxb3**. Can Black still take the rook if a knight takes on d5 instead?

White’s third listed reply changes the answer. **15.Nxd5 cxb3 16.Nxc7#** is mate. The knight on c6 covers d8 and e7, and White’s queen covers d7. Try taking the dangerous knight first with **15...exd5**. If White recaptures with **16.exd5**, Black can still play **16...cxb3**.

Depth 10 rated **15.Nxd5** Good. The million-node check downgraded it to an Inaccuracy. The mate after **15.Nxd5 cxb3** is verifiable on the board.

## What the review data support

Across 256 public rapid games the reply changed at **441 of 1,009** review moments, stayed the same at 567 and was unavailable at one terminal position. Among the 441, a fresh search rated 340 saved replies Good, rated 42 lower and omitted 59.

Of 436 saved follow-ups, 72 were illegal after the other reply, 21 changed the target or captured piece, and five more changed check status. Three of the remaining 338 allowed immediate mate only on the new branch. The app graded 322 of the 338 Best or Good originally. After the switch those received **215 Best or Good, 29 Inaccuracy and 78 Mistake or Blunder**.

**Different lines can still support the same move.** A separate check accepted both replies and the saved move on its original branch in 253 pairs. The lines suggested different follow-ups in 182. Repeating the original move still passed in 110 of those 182. [Even matching moves can hide a forced mate.](METHOD.md#when-both-lines-suggest-the-same-move)

**When the first reply stays the same**, try the other replies already graded Best or Good. Use the first that makes the saved move illegal, changes the target or check, or newly allows mate in one. The existing answer and local rules suffice. Of 567 unchanged replies, 425 had a saved follow-up and an eligible alternative.

| Existing answer | Additional moments | Illegal | Changed target | Changed check | New mate in one |
|---|---:|---:|---:|---:|---:|
| Direct move, two replies | 114 | 74 | 25 | 15 | 0 |
| Line question, three replies | 137 | 88 | 27 | 21 | 1 |

The third candidate added 23 moments. In 17 of those, the separate check accepted both replies and the original continuation on its own branch. In 20 of the 48 cases with a changed target or check, repeating the move still passed. Ask what changed before offering a verdict.

No players received these questions. Test prediction against simply inspecting both lines using first unaided decisions days later on unseen boards where the move works and where it fails.

[Methods and data](METHOD.md) · [Check the examples](examples.py) · [Recompute the counts](audit.py)
