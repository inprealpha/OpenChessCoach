# Second look

The Player chooses a move from a finished game, tries the reply they fear and decides whether to change. The desktop then checks each decision. This works without a saved Review.

**Reached from** Main menu → Review your games → **Practise** under Second look (`#/second-look`). Requires a connection to the desktop that holds the games. With no suitable turn, the screen explains how to get another.

## Drive

Use a fresh default verify game for each screen size. Avoid starting a Review for the first example. A Review would make a different choice possible.

1. Open Second look. White faces 5…exd4. The board shows the previous move. No Coach panel, grades, answer arrows or move suggestions should appear.
2. Play Qxd4. Step back, check the starting board and select **Back to the reply**. As Black play a6. Step back and forward to inspect the idea. No answers yet.
3. Select **Change my move**, then cxd4. Compare **Qxd4 Bxd4** with **cxd4 Bxd4**. The first loses the queen on d4. The second puts a pawn on d4 and leaves the queen on d1. Black's a6 stays under **As Black**. **In the game** shows cxd4 Bb4+.
4. Select **New move**. Try a different reply on the board and return with **Back to choices**. With cxd4 selected, use **Ask** with an empty box. Check the Why Question compares cxd4 with Qxd4. The next turn starts with all feedback hidden again.
5. On a separate fresh copy play cxd4, Bb4+, then **Keep cxd4**. Inspect **My Second look record**. Check it again after reloading.
6. With a turn completed, use the verify clock to advance a day. Import another finished game with the following movetext, playing White. Choose a different opponent from the first game.

```pgn
[White "Player"]
[Black "Return"]
[Result "1-0"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. cxd5 exd5 6. e3 1-0
```

7. Return to Second look and reload. Play Nf3 after 5…exd5. This time one move is enough. Check the record with its two separate groups of turns.

## Proof

Run `e2e/journeys/second-look.spec.ts`. Check `coachctl db get practice_offers` before the answer and `practice_turns` afterwards. Until the Player selects Ask, no rows were added to `coach_calls`, `reviews` or the Profile’s grade counts. The first completed turn records game 1, ply 11, d1d4, a7a6 and c3d4. Reloading, opening on a second device or changing sides must never add a second row for that position.

The backend tests exercise the reviewed case with local forecasts, near ties, a harmful change, an overlooked forced mate and removal or a side change during play. The web tests check the claims against legal positions, including two different pieces playing the same notation.

## Gotchas

- The desktop considers up to twelve recent games and positions from ply 9 through 160. With a saved Review the desktop can use its grades and up to four predictions if the local model is already warm. With neither it prefers a choice after a capture. The Review and the game remain intact.
- One move suffices for a turn ending the game or for a later try. A later position matches a check, a capture without check or another move in a different game that has not been opened for Second look. The record describes these choices. It does not measure improvement in later games.
- If the search after the first move uncovers mate, changes a result across Best or Good or shifts by a Mistake-sized amount, the Player can still play through them. The comparison stays out of the counts. Sample games stay out too.
- Switch the linked account. A game known to belong to the previous Player cannot supply the new Player’s practice or follow-up count. A Review excluded as someone else’s game when saved stays excluded after unlinking. The sample remains available for trying the feature.
- Move the test clock back after receiving a later position. A position that is no longer due stays reserved. It becomes available again when the full day has passed and both games are eligible.
- Deleting the game or changing the side removes its turns. An open position can be offered again. The desktop refuses a second submission of the same position once it has a result.
