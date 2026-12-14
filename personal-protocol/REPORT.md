# What did you think was forced?

A Player says, “I thought only the king could take.” Another says, “I thought the king had to take.” A Coach should put different positions in front of them.

In the first case, look for a second piece that can capture. In the second, even a king stepping away disproves the claim. This difference comes up often. In January 2013 rated Lichess games, **23,889 of 31,345 direct checks where only the king could capture the last mover still allowed Black or White to decline the capture**. That is 76.2%.

## The lesson fits on one square

Two independent games reached 7.Bxf7+ with the same pieces on the same squares except e5. The kings, castling rights, side to move and move number all match. First try to answer the check with a piece other than the king.

| On e5 | Every legal reply | What the game showed | Stockfish’s best reply |
|---|---|---|---|
| Black knight | Ke7, Kxf7, Nxf7 | Nxf7, then White castled | Nxf7 |
| Black pawn | Ke7, Kxf7 | Kxf7, then Qxd8 | Ke7 |

The knight can take on f7. The pawn cannot. **On both boards, the king can step to e7.** On both boards Kxf7 leaves the queen on d8 unguarded, allowing Qxd8. This is why “only the king could take” deserves a different question from “the king had to take.”

Stockfish 18 Lite, one thread, five lines, gave the same verdicts at depths 14 and 18. Bxf7+ was a Mistake with the knight on e5 and Best with the pawn. Kxf7 was a Blunder on both. The game continuations are historical moves. The best replies come from separate searches.

## Use the Player’s position first

In a third game, 11.Bxf7+ left three legal moves. Rxf7 was Best. Kxf7 and Kh8 were Blunders at both search depths. The next question depends on the Player's account. The wording below is illustrative.

| What the Player reports | What to check now | What to try on fresh boards |
|---|---|---|
| “Only the king could take.” | Rxf7 also captures. | Change the piece on e5. |
| “The king had to take.” | Rxf7 and Kh8 are alternatives. | Hold Kxf7 fixed. Is there also a king escape? |
| “The check had to move the king.” | Rxf7 leaves the king on g8. | Compare …b6 and …Qb6. Can the queen answer the check? |
| “I saw the rook take and I could get it right back.” | After Rxf7, White has 29 legal moves and zero immediate recaptures. | After Rxf7, try a knight on g5 and one on f3. |

On this third board, the preceding move …dxe4 opened the bishop’s path through d5. No other legal move for Black one turn earlier preserves this Bxf7+ from c4. Show the actual reply first. Offer an independent example to find out whether that idea survives a change of board.

## What the language model contributes

Let the Coach choose which claim to check, including whose turn the claim concerns. The desktop checks the exact board, counts every legal reply and supplies the practice question. A Player can choose a different question or ignore it. Keep one question for later only if the Player asks. A report of what someone thought is useful for choosing a question. Evidence of what they can do comes from their play.

A small blind test used 18 authored utterances about 11.Bxf7+, including corrections, uncertainty and cases where the Coach should offer nothing. The answer key was frozen in advance. Each fresh context saw the same combined worksheet. The two runs used the same model.

| Method | Exact choices | Correct active choices, including the board | Unwanted offers on six controls |
|---|---:|---:|---:|
| Language model, first run | 18/18 | 12/12 | 0 |
| Language model, second run | 18/18 | 12/12 | 0 |
| Simple keyword rules, written after seeing the test and key | 14/18 | 11/12 | 3 |

The keyword rules mistook a friend’s idea, a retracted claim and a later consequence for practice requests. They also missed a correction about whether the king must move. The two model runs establish that the distinction can be expressed through this interface. They share 18 examples and one board. A deployed Coach, spontaneous Player language and improved learning remain untested.

**The comparison that should decide adoption is a direct choice of the four questions.** Both approaches should offer identical boards and feedback. Compare wrong suggestions, corrections, skipped offers, time to a relevant board, and unaided first attempts on a different position after a delay. If the direct choice works as well, keep the simpler path.

## What the data supports

Across 121,332 games, White played Bxf7+ in 3,286 games (2.71%). The two distinctions above appeared together much less often than checks in general. A game contained examples on both sides of the “king alone can capture” question in 5,509 cases (4.54%). Only 1,692 games (1.39%) contained both a forced king capture and a king-only capture that could be declined. These figures combine both colours. They count board opportunities, with no measure of Player intent.

A separate sample tested altering the previous move. Among 127 applicable positions, a Best or Good move in the preceding five Engine choices changed whether only the king could take in 31 cases, and whether the king had to take in six. Asking for just one changed legal reply while preserving the king square and avoiding captures, castling and promotion in the preceding choices left ten and five cases. A small public set means the Coach can still offer a precise comparison when a nearby variation is unavailable.

## Replay and credit

[Four first comparisons](examples.json) and [four later comparisons](later.json) contain only moves and the next two plies of actual play. Replay `moves` from the standard start. Keep `horizon` hidden until the Player has answered. The first board of each pair admits a legal witness. In seven of eight pairs the recorded reply demonstrates it. In the later “exceptKing” pair the game continued with Kxf2 even though Ke2 was also legal. See the [first](rules-receipt.json) and [later](later-receipt.json) move lists for the full answer sets. Mix presentation order, accept any legal witness, and distinguish a correct “none” from a move the Player demonstrated.

All 16 paths are from [Lichess’s January 2013 rated standard games](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst), by Lichess contributors, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Stockfish’s complete one-ply move lists matched the app’s rules on all 16 boards. The benchmark compared two search depths on hand-picked examples. One later bishop capture changed from Mistake to Blunder between depths. Legal replies decide these questions.

See the [reproduction notes](REPRODUCE.md) for selection, exclusions and limits.
