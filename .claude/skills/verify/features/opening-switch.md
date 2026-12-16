# Opening switch

Open **Learn → Opening switch** (`#/opening-switch`) on a healthy `default` verify run.
Check the board at 1280 × 800 and 390 × 844.

## Try a pair

1. Choose **Try it**. After `3…Bc5`, move the knight from f3 to g5. The green reply arrow
   points from d8 to g5. Expand the explanation, then choose **Play 4…Qxg5**.
   The black queen lands on g5. The board and both move rows stay in view.
2. Choose **3…Nf6**. White’s knight is back on g5, Black’s knight on f6 blocks the queen
   and the capture arrow is gone. Open **Italian Game → Flip board**. Check **Black at
   bottom** by the moves, 11 px coordinates on the phone and the line from d8 stopping at
   f6 on the flipped board. The selected moves are unchanged. Press **F** to flip back.
3. **Play 4…d5** cuts off the bishop. **Undo** takes back that pawn move. Try a different
   reply on the board, then **Reset**.
4. Open **Pairs → Scandinavian**. Choose **2.exd5**, then **1…e5**. The board stops after
   `1…e5` and says `exd5` is illegal. The capture button is disabled.

## Use a finished game

1. Choose **Pairs → Use my games → Choose one finished game → bijean vs ikatsca**.
   Confirm **I played White**. Open the **05 Jan 2013** row. It keeps the game’s move order,
   `1.e4 e5 2.Bc4 Nc6 3.Nf3 Bc5 4.c3 Nf6`. **Open full game** links to `#/review/1`.
2. Choose **Compare**. Expect “What if you play c3 after 3…Nf6?” with no White move
   selected. **What to look for** asks about the centre. Neither the text nor the board
   gives away Black’s next move. Choose **4.c3**. Now White can offer the e-pawn and the
   reply arrow shows `4…Nxe4`. Switch to **3…Bc5** and the same pawn supports d4.
   Choose **Games → Set aside** to see another pair. **Show set-aside pairs** brings the
   Italian Game back.
3. Choose **Practise without my games → Use my games**. Expect **No account linked** again.
   Check `npm run -s coachctl -- db get games` for the original game with White as the
   Player. The same command for `coach_calls`, `reviews` and `lesson_progress` finds no rows.

## Check a linked account

In **Player Profile → Link an account**, choose Lichess, enter `CoachVerify` and save.
Return to **Use my games**. Expect **No games to compare yet**. Choose **Import games →
Fetch finished games**. Verify mode uses recorded games. Return to **Use my games** and
check that one of the three games matches the Open Game. The **31 Dec 2012** row ends in
`3.Bc4 Bc5`. Choose **Compare → 3.Bc4**. After `2…Nf6` Black can play `3…Nxe4`.
Switch to **2…Nc6** and the knight can no longer take e4.

## Return to the Scoresheet

From **Review your games** on desktop, start the Review for ikatsca. Choose **Next moment**,
flip the board and type a question without sending it. Choose **Practice → Opening switch**.
Keep one **‹ Review** at the upper left through **Use my games**, selecting a game and
**Compare**. **Games** returns to the recommendation. **‹ Review** returns directly to the
same reviewed position with Black below and the draft still in the Ask box.

Check the shared Ivory pieces on the board and the move buttons. In dark mode, check the
title menu, description and both rows at 393 × 852 and 852 × 393. All controls must clear
the camera and home indicator. On a direct visit there is no **‹ Review**.

After building the web app, run the journeys for keyboard and touch controls, offline
practice, changed games, ambiguous dates and returning to the Scoresheet.

```bash
npx playwright test e2e/journeys/opening-*.spec.ts
```
