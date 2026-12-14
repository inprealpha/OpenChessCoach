# Move order

Open Learn → Move order (`#/move-order`), or a saved Review of the Player’s own game →
Review options → Review notes → Moments → Check move order.
Run `npm run test:journeys -- move-order.spec` after the web build.

## Learn

1. With no game imported, choose **Bishop first**. Both plans end alike if Black plays Bg7.
   The board faces Black. Before trying a reply there should be no answer, grading, arrows
   or Coach panel, even after Home and End.
2. Try Bg7. White could finish with Nf3. Choose **Try again** and take the bishop with
   the queen from d8. The queen stays on g5 and the knight is still on g1.
3. Select **Try Nf3 first**. The board shows Nf3, Bg7, Bg5. Play d8 to g5 again.
   The move is still legal. Follow the green reply arrow by playing f3 to g5, or press
   **Play the recapture**. The white knight replaces the queen.
4. **Compare both plans** shows the positions after the same three moves in the two
   orders. Switch between **Bishop first** and **Knight first**. Piece placement, turn,
   castling rights and legal en passant match. **Show the interruption** returns to the reply.
5. Step, flip, try another line and use **Back to replay**. Ask a Why Question about the
   early Qxg5. Only this explicit question adds a row to `coach_calls`. Its brief names Black
   and the queen move from the position *before* that capture. The short-phone journey also
   finishes the comparison offline, with the Ask box disabled.

## A saved Review

Import this as Black and start the Review. Reopen it and choose **Check move order**.

```pgn
1. e4 e5 2. Bc4 d6 3. Qh5 Qe7 4. d3 Nf6 0-1
```

- Black has no key moments. The practice starts before Black’s third move, with White at the
  bottom. Choose **Knight first** and play Qxf7#. Try Qe7 first and repeat h5 to f7. This time
  the same move gives check and the black queen can take the white queen. Other answers to
  the check are legal.
- Opening the Review starts no move order search. This example takes two desktop Engine
  requests on demand, with a limit of four across all candidates. Reopening the practice
  inside the same Review reuses the result.
- **Back to Review** restores the board and the unsent question. Compare `games`, `reviews`
  and `coach_calls` before and after. All three stay unchanged.

For a game outside the Learn examples, import this position as Black. Review all three
moves (each graded Good). Try **Bishop first** as White and play d1 to g4. Repeat the
capture after Nf6, Bg2, Bg4. Black can now recapture from f6.

```pgn
[SetUp "1"]
[FEN "rnbqkbnr/1pp2ppp/p7/3p4/1P2p3/P3P1P1/2PP1P1P/RNBQKBNR b KQkq - 0 5"]

5... Nf6 6. Bg2 Bg4 0-1
```

Import the following as Black for the lookalike. Start its Review and check move order.

```pgn
[SetUp "1"]
[FEN "rnbqk1nr/pp3ppp/2pb4/3p4/3P4/2NB1N2/PPP2PPP/R1BQK2R b KQkq - 3 6"]

6... Qe7+ 7. Be3 Nf6 0-1
```

The queen and knight still reach the same ending with Be3 between them, but the Engine
prefers Nf6 first. The Review should say it found no clear example. **Try an example from
Learn** opens a labelled example and **Back to Review** restores the game.
