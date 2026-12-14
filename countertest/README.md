# One rook move changes the answer

Black to move. White is considering **Rd8+** and **Bc2**. Can Black leave both moves legal and make just one of them fail?

Black to move with a rook on c6 and a knight on e4. White has a rook on d1 and a bishop on a4. The following FEN sets up the position.

```
6k1/1b3pp1/p1r4p/P7/B1p1n3/4KN1P/1P4P1/3R4 b - - 1 34
```

## Try it in two moves

1. **Set the trap.** Play a sound move for Black that punishes **Bc2** while leaving **Rd8+** playable. White must still be able to play either move.
2. **Prove it.** White plays Bc2 anyway. Find a check that guarantees Black can take the rook on d1 next move, whatever White does.

For a shorter warm-up, reverse the target. Set up against **Rd8+**, keep **Bc2** playable, then answer the check. Ask the two versions independently and hide both solutions until the attempts are finished.

## Why the move order matters

**34...Re6** puts the rook on the same file as White’s king. At first the knight on e4 blocks the rook. After **35.Bc2 Nc3+!**, the knight clears the file and attacks d1. White has to deal with the rook’s check.

One continuation is **36.Kf2 Nxd1+ 37.Bxd1 Bxf3 38.Bxf3**. Black has won a rook for a knight. White could instead have played **35.Rd8+ Kh7 36.Kd4**.

All six legal evasions after 35...Nc3+ leave the rook available. Black can play **...Nxd1+** after Kf2, Ne5 or Be4, and **...Nxd1** after Kd2, Kd4 or Kf4. Across those six replies, separate 350,000-node searches put Black between +499 and +774 centipawns after taking the rook.

**The tempting 35...Nf2+? also checks and attacks d1.** Five of White’s six legal answers allow the capture. The sixth is **36.Kxf2!**. The evaluation drops to −479 for Black, compared with +519 for ...Nc3+. A grader that checks only whether the knight attacks the rook would accept both answers.

Moving the knight first creates another trap for the grader. **34...Nc3? 35.Bc2 Re6+** also forces a capture on d1. White can refuse to cooperate with **35.Rd8+ Kh7 36.Bxc6**, and the initial knight move scores −629 for Black. The exercise needs both a sound first move and a concrete continuation.

## The reverse test

After **34...Rc8**, the check **35.Rd8+** runs into **35...Rxd8**. Black’s only other legal reply, ...Kh7, allows Rxc8. White should prefer **35.Bc2** between the two candidates. The position after **34...Rc7** is a useful control since both White moves work.

| Black’s setup | White tries Rd8+ | White tries Bc2 |
|---|---:|---:|
| Rc8 | +645 | +97 |
| Re6 | −2 | +510 |
| Rc7 | +25 | +30 |

Values are centipawns from Black’s perspective after White’s action. Larger values favor Black. These are unrestricted Stockfish 17.1 searches at 350,000 nodes. A search restricted to a specific reply can differ slightly. The legal proof of the d1 capture is independent of the evaluations.

## What earns credit

- **For Black**, credit the setup and proof separately. Of 27 legal first moves, 24 preserve both White actions. Only Rc8 allows an immediate capture of the rook after Rd8+. Only Re6 and Nc3 allow a checking continuation that guarantees taking the rook on d1 after Bc2. The unsound Nc3 fails the first-move test.
- **For White**, specify the two moves being compared. If the learner can play freely, recognize alternatives. After ...Rc8 the review found Bc2, Ne1, Rc1, Rd4, Bd7, h4 and a borderline Rb1. After ...Re6 it found Rd8+, Kd4 and Nd4. These moves fit a 90-centipawn allowance and a −170 floor at the deeper check. Recheck close calls before rejecting a move.
- **For a short trial**, use ...Re6 first. It separates a convincing-looking check from a forced gain. The ...Rc8 version makes a useful easier control. A second example contrasting ...gxf6 with ...Qxf6 admits 26 and 27 White alternatives under the same rule. It works better as a focused comparison between Ne5 and Nh4.

The study tested move selection and grading on selected tactical positions. Measuring learning would require later, unseen decisions by players.

[See the full comparison across 312 exercises](Results.md) · [Reproduce the tests and inspect the evidence](REPRODUCE.md)
