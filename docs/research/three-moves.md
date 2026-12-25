# Which of three moves lose something?

For a Player below 1400, other people's positions in Second chances show three moves and ask which of them lose something. One judged wrong comes back on two later days at most. A simulated player who gives each likely move a short look (their checks and captures, the best answer, then a count) gets 57 in 100 of what the Engine's choice would get, and 43 when looking only at the move they like. From 1400 on such a look gets less than half, so a stronger Player is still asked for a move.

`data-prep/three-moves.ts` picks them from the moves that Maia-3 gives 3 in 100 or more at the position's level:

- **Loses something**: costs at least 26 points of winning chance in 100, and material is gone once the Engine's line comes to rest, or it is mate. A move that only misses a chance is never shown: nobody could point at what it loses.
- **Safe**: costs at most 14, and nothing is gone, also not later in the five half-moves the app shows. The last part was added a day later: of 600 safe moves, 11 lost a pawn or more there after a quiet first answer, beside the words "wins nothing". Their 10 positions no longer ask it, so 390 do.
- Everything between, and a losing move the app has no reason for, is left out.

None, one, two and all three lose something in 1, 3, 3 and 1 of every eight positions, as if each were decided by the toss of a coin.

| Checked before it was built (25 December 2026) | Mark | Result |
| --- | --- | --- |
| Positions of 800 to 1400 with a losing and a safe move among three | 300 | 361 of 874; 400 ship, those with none or three losing among them |
| Of 40 of the app's reasons, read by Claude: miss the point, false | 4, 0 | 1, 0 |
| Judgements in ten minutes, against a move and its answer | 1.5 times | 2.2 times, by assumed thinking times; 1.1 times if naming the answer counts as a judgement too |
| Right at 800 and at 1200, by two stand-ins for a player | 10 to 90 in 100 | 55 and 56 by what Maia-3 prefers; 77 and 75 for one who sees what hangs and slips twice in ten |
| Best rule of thumb for which lose (a capture, a check, the least usual ...) | 65 in 100 | 60 |

A careful look at what hangs after each move finds nearly all the losing ones, so this is practice in looking every time, not in seeing far. ## Asking the Coach why

The Player didn't play these moves, and a safe one they marked is their mistake, not the move's. Opus was asked about eight of the moves, and "why was I wrong?" about four of them again. It talked about the right move each time. But of a safe move marked as losing it said "You weren't wrong: Rd8 was the best move", or found fault with the move. Told what the Player had answered, it said "Rd8 doesn't lose anything", four of four right. So the Coach is told (`judged`).

**Nobody has shown that it makes anyone hang fewer pieces, and the app doesn't say so.**
