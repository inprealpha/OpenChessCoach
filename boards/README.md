# What did the check force?

Take Black in the first four diagrams. Before opening each answer, say which moves are possible. Can a piece other than the king take the checker? Can the king stay on its square? Does the king have to take? Write down a move that proves each “yes”. To claim a move is forced, rule out the alternatives.

The side to move is at the bottom. Each board link opens a copy in the sample web app. The [positions](positions.json) work in other analysis boards too. The examples below test legal possibilities. A legal reply may still be a poor choice.

[Skip to the ten exercises](#ten-more-positions) · [Field notes](../README.md)

### A · The castled king

**Black to move.** White has just played 11.Bxf7+. Name every reply. If a rook takes the bishop, can White take that rook straight back?

![Black to move · The castled king](11.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=r1bq1rk1%2Fppp2Bpp%2F2n5%2F8%2F1b1Pp3%2FP4N2%2F1P3PPP%2FR1BQ1RK1%20b%20-%20-%200%2011)

<details>
<summary>Check your answer</summary>

**11…Rxf7** gets out of check without moving the king. White has 29 legal moves. None takes the rook on f7. **11…Kxf7** also takes the bishop. **11…Kh8** leaves it where it is. Finding one reply with the king still on g8 is enough to disprove the idea that it had to move.

</details>

### B · The same check on move three

**Black to move.** After 1.e4 e5 2.Bc4 Nf6 3.Bxf7+, try to leave the king on e8. If you cannot, does that mean it has to take?

![Black to move · The same check on move three](12.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=rnbqkb1r%2Fpppp1Bpp%2F5n2%2F4p3%2F4P3%2F8%2FPPPP1PPP%2FRNBQK1NR%20b%20KQkq%20-%200%203)

<details>
<summary>Check your answer</summary>

The king has to move. The bishop checks from the very next square, so nothing can block. The rook is still on h8. **3…Kxf7** takes the bishop. The pawn that went to e5 has left e7 free, so **3…Ke7** also works as an answer to check.

</details>

### C · The long diagonal

**Black to move.** After 1.e4 d5 2.Bb5+, can Black take the bishop? Can the king stay on e8? Find one reply, then see how many you missed.

![Black to move · The long diagonal](13.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=rnbqkbnr%2Fppp1pppp%2F8%2F1B1p4%2F4P3%2F8%2FPPPP1PPP%2FRNBQK1NR%20b%20KQkq%20-%201%202)

<details>
<summary>Check your answer</summary>

Nobody can take the checker. The bishop checks along **b5–c6–d7–e8**. Put something in its way. **2…c6** and **2…Nc6** use the first gap. **2…Bd7**, **2…Nd7** and **2…Qd7** use the second. Every legal reply leaves the king in place.

</details>

### D · One square to inspect

**Black to move.** After 1.e4 c5 2.Bc4 Nc6 3.Bxf7+, which reply from B has disappeared? What changed?

![Black to move · One square to inspect](14.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=r1bqkbnr%2Fpp1ppBpp%2F2n5%2F2p5%2F4P3%2F8%2FPPPP1PPP%2FRNBQK1NR%20b%20KQkq%20-%200%203)

<details>
<summary>Check your answer</summary>

**3…Kxf7** is forced. Black moved the c-pawn this time. The pawn on e7 occupies the escape square. With the bishop checking from the next square, there is no room to block.

</details>

## Ten more positions

Try these in any order. Each number matches a game in [Questions.pgn](../exhibits/Questions.pgn) and [Answers.pgn](../exhibits/Answers.pgn). Boards 3 and 4 test an almost identical check. Try 9 and 10 together to see whether a piece that blocked a line a moment ago still matters.

### 1 · Which piece takes first?

**White to move.** White is eyeing the queen on a7. Black might take back with the bishop. What if Black does something else?

![White to move · Which piece takes first?](01.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=1b2r1k1%2Fq4ppp%2F8%2F2Q5%2F8%2F2N4P%2F5PP1%2FR5K1%20w%20-%20-%201%202)

<details>
<summary>Check your answer</summary>

After **2.Rxa7**, Black can ignore the rook. **2…Re1#** ends the game because the bishop on b8 guards h2. Try **2.Qxa7** instead. After **2…Re1+**, the rook is still on a1 to play **3.Rxe1**. If **2…Bxa7 3.Rxa7 Re1+**, the bishop has left its diagonal and **4.Kh2** is possible.

</details>

### 2 · Before the sacrifice

**White to move.** Try 11.Bxf7+. What can White still capture after each reply? Compare playing axb4 before and after the check.

![White to move · Before the sacrifice](02.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=r1bq1rk1%2Fppp2ppp%2F2n5%2F8%2F1bBPp3%2FP4N2%2F1P3PPP%2FR1BQ1RK1%20w%20-%20-%200%2011)

<details>
<summary>Check your answer</summary>

After **11…Kh8**, **11…Kxf7** or **11…Rxf7**, White’s only capture is still **12.axb4**. The difference shows up one move later.

* Play **11.axb4 exf3 12.Qxf3**. White has traded a knight for a bishop and kept the bishop on c4.
* Play **11.Bxf7+ Rxf7 12.axb4 exf3**. White also gave up that bishop for the f-pawn. Look down the f-file. Copying **13.Qxf3?** now allows **13…Rxf3**. The check brought that rook to f7. Try **13.gxf3** instead.

</details>

### 3 · Who can take?

**Black to move.** Black is in check. Which pieces can capture the bishop on f7? Look at the d-file before you use the king.

![Black to move · Who can take?](03.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=r1bqkbnr%2Fppp2Bp1%2F7p%2F4n3%2F4P3%2F8%2FPPP2PPP%2FRNBQK2R%20b%20KQkq%20-%200%207)

<details>
<summary>Check your answer</summary>

The knight on e5 can take with **7…Nxf7**. The king can take too, but **7…Kxf7 8.Qxd8** loses the queen on d8. **7…Ke7** declines the capture.

</details>

### 4 · Same question, different piece

**Black to move.** Compare e5 with board 3. Which answers to check survive?

![Black to move · Same question, different piece](04.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=r1bqkbnr%2Fppp2Bp1%2F7p%2F4p3%2F4P3%2F8%2FPPP2PPP%2FRNBQK2R%20b%20KQkq%20-%200%207)

<details>
<summary>Check your answer</summary>

The pawn on e5 attacks d4 and f4. It cannot reach f7. **7…Kxf7** is the only capture, and **8.Qxd8** still takes the queen. **7…Ke7** is the other legal reply. Only one piece can capture, yet taking is optional.

</details>

### 5 · When is it too late?

**Black to move.** Black is considering 15…Ba6. After 16.Nf6+, can any legal reply stop Qh7 mate? If necessary, change the earlier move.

![Black to move · When is it too late?](05.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=rnbq1rk1%2F4bpp1%2F2p1p2p%2Fp7%2F1p1PN3%2F2PQ4%2FPPB1NPPP%2FR4RK1%20b%20-%20-%201%2015)

<details>
<summary>Check your answer</summary>

After **15…Ba6 16.Nf6+**, all three replies (**Kh8**, **Bxf6** and **gxf6**) allow **17.Qh7#**. Go back a turn. Try **15…g6 16.Nf6+ Bxf6**. The pawn on g6 blocks the path from d3 to h7. This line answers the immediate threat. It makes no claim about the best move in the whole position.

</details>

### 6 · Castle by habit?

**Black to move.** White wants to castle. Black plays either 9…d6 or 9…d5. What does each pawn attack?

![Black to move · Castle by habit?](06.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=rnb1k2r%2Fpppp2pp%2F5n2%2F8%2F1bB5%2F2N2N2%2FPPP2PPP%2FR1B1K2R%20b%20KQkq%20-%205%209)

<details>
<summary>Check your answer</summary>

On d6 the pawn attacks c5 and e5. On d5 it attacks c4 and e4. After **9…d5 10.O-O dxc4**, White cannot take back on c4. Try **10.Bd3** to move the bishop first.

</details>

### 7 · Change the opponent’s plan

**White to move.** Black intends to play …a6. Find two ways for White to make that plan costly if Black sticks to it.

![White to move · Change the opponent’s plan](07.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=r1bq1rk1%2Fpppp1pp1%2F2n2n1p%2F2b1p3%2F2B1P3%2F2NP1N2%2FPPP2PPP%2FR1BQ1RK1%20w%20-%20-%202%207)

<details>
<summary>Check your answer</summary>

**7.Na4** and **7.Be3** both attack c5. Try **7.Na4 a6 8.Nxc5** and **7.Be3 a6 8.Bxc5**. Black is free to change plans. These lines explain why sticking to the forecast can lose a bishop.

</details>

### 8 · Two diagonals

**White to move.** After 25.Bg4 or 25.Bf3, which bishop can take the rook after …Rc8+? What if Black plays …R8e4 instead?

![White to move · Two diagonals](08.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=4r1k1%2Fp4p1p%2F1p1p2p1%2F3P2PB%2F8%2F2KR3P%2FPPP2P2%2F4r3%20w%20-%20-%200%2025)

<details>
<summary>Check your answer</summary>

After **25.Bg4 Rc8+**, the bishop can play **26.Bxc8** along g4–f5–e6–d7–c8. A bishop on f3 cannot. It covers e4 instead. Try **25.Bf3 R8e4 26.Bxe4**. Black’s other rook can play **26…Rxe4**, so check the rest of the trade too.

</details>

### 9 · Is the recapture legal?

**Black to move.** Black is about to play 23…gxf6. Can the knight on g4 take the pawn on f6?

![Black to move · Is the recapture legal?](09.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=r5qr%2Fppp2kp1%2F2nb1B2%2F4pP2%2F3pP1N1%2F3N1Q2%2FPPP2R1P%2FR5K1%20b%20-%20-%200%2023)

<details>
<summary>Check your answer</summary>

**No.** Once the pawn leaves g7, the black queen on g8 looks down the file at the white king on g1. The knight is the only thing in its way. Moving it would expose the king.

</details>

### 10 · Check the file again

**White to move.** After 40.Qxf4, can the black pawn on g5 take White’s queen?

![White to move · Check the file again](10.png)

[Play this position](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/board?fen=3r4%2F8%2Fp5k1%2F1ppp2p1%2F5q2%2FP1P2PQ1%2F1P5P%2F4R2K%20w%20-%20-%202%2040)

<details>
<summary>Check your answer</summary>

**Yes, 40…gxf4.** Before the move, the queen on g3 faced the king on g6 along the g-file. Taking the other queen moved it off that file. The pawn is free to move.

</details>

## About these boards

The images come from the [Scoresheet board](https://github.com/inprealpha/OpenChessCoach/blob/ca1e35e4da6608c85eed1270faab4178badad158/THIRD_PARTY_NOTICES.md#chess-pieces) at twice the displayed resolution, using the project's Ivory pieces. The capture checked the square labels and orientation for all 896 squares. The [replay](check.py) verifies the diagrams’ position strings, links, check evasions and key variations. The [exercise checks](../exhibits/check.py) verify the PGNs independently. A maps to 11 in [positions.json](positions.json), B to 12, C to 13 and D to 14. These public examples are unsuitable as unseen tests for someone who has read them.

[Back to the study](../README.md) · [Methods](../exhibits/methods.md) · [Reproduce the results](../REPLAY.md)
