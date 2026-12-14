# Scoresheet playback and practice

I started with an unfamiliar saved game and tried to understand the first mistake, play the suggested alternative, compare replies, and get back to the exact position. I then checked the implementation against the behavior I had seen. I used local Chromium and WebKit with keyboard, mouse, and emulated touch. Screen sizes included 320 × 568, 390 × 844, compact landscape, tablet, and desktop. I checked both an older saved review and a fresh review that included the Coach’s checked replies.

These notes describe the builds available during the evaluation. They are historical observations. The package omits the local browser sessions, screenshots and saved-review fixtures. The [fixed-input replay](replay.md) checks the underlying chess logic separately. A later code revision may have changed the interface.

## What worked on retest

- **Move accuracy.** I visited all 48 half-moves on both phone and desktop in Chromium. The selected move matched the control each time. Across 244 candidate rows, the displayed and accessible percentages agreed, the played and best rows matched the phone summary, and the ordering favored the side to move. For the phone’s Before views, the board matched the corresponding desktop position. For After views with a following move, it matched the next desktop Before position. All 48 short captions fit at 390 × 844.
- **Two replies to 18.Qe2.** From the third key moment, the fresh review distinguished the Review line 18…Nxd4 from the Coach’s check 18…Qd6. Both were playable, with arrows pointing to the correct destinations. Compare replies restored the same position after Qe2. Playing a third reply, 18…Qe6, worked too. The older review lacked this structured comparison. I checked that its separate continuation was described as one possible reply.
- **Move order.** In the first explanation, I tried a legal non-capture in both positions where the queen cannot be taken. The revised feedback no longer demanded an impossible capture. The First prompt now describes the White move already played. Taking the experiment into a line and returning restored the starting review. Playing the recorded continuation no longer described a move as an alternative to itself.
- **Navigation.** A key-moment dot on the phone previously jumped to an unrelated move. It now selects the move above it. Turning the phone to landscape and back keeps the current move of a nine-ply line visible. The board and step controls fit on tested phone landscape sizes. A non-key Before position and the start position both survived a round trip through the full move list.
- **Practice.** I tested the local plan axb4, exf3, Qxf3, tried the reply Qxd4, and returned to the original board. I also returned from a plan started on a variation and used browser Back after launching a plan from an After position. The saved position, orientation, and relevant action remained available.
- **Keyboard and status.** Desktop Tab reached the board in nine presses instead of traversing all moves. Returning from the move-order explanation restored visible focus even at 320 × 568. Evaluation mode now announces the same units it displays. Autoplay stopped when a question draft received focus or the layout switched to phone. After a checkmate or threefold repetition in a local line, the Ask header and player strip now show the outcome.
- **Touch edge cases.** I cancelled a promotion with Escape and underpromoted to a knight. The chooser restored focus to the pawn or its destination. A draft survived closing and reopening Ask as well as orientation changes. At a simulated short keyboard height, the input and submit control stayed reachable.

## Issues observed during the evaluation

The following checks are useful after any further changes to the board or action bars.

| Reproduction | Observation |
| --- | --- |
| At 320 × 568 show After 11.Bxf7+, flip, and try d8 to d5. | The persistent check warning covered the entire eighth rank, including the king. Keeping feedback away from pieces would allow the player to inspect the position. |
| Start desktop autoplay from Before 11 and select the pawn on a3. | The timer advanced while the pawn was selected, clearing the destinations. Board interaction should pause playback. |
| At 1024 × 768 with a coarse pointer inspect the adjacent playback controls. | They measured 28–32 × 40 pixels even though the score rows already had 44-pixel targets. |
| At 18.Qe2 play a reply, activate Compare replies with Enter, then Tab. | Focus moved to Ask, skipping both newly displayed choices. Moving focus to the first reply would make the comparison easier to repeat. |
| Tap the same pawn twice. | The pointer left it selected. Keyboard Enter twice cancelled. The next tap elsewhere could produce an unwanted illegal-move warning. |
| In dark mode inspect the captured black pieces beside White. | Their tiny dark silhouettes nearly disappeared into the strip. The accessible description was accurate. |

## Scope

These are browser checks on a local fixture. Touch and constrained keyboard heights were emulated. I did not use a physical phone or a screen reader. The accuracy check compared the interface with its own saved choices and positions. It did not independently recompute engine evaluations. I did not send a Coach question, start or modify a saved review, or change application settings.

The two-reply comparison passed in both browsers. One additional WebKit check after manually flipping the board reached the plan and located Back to Review, but the tap timed out waiting for a stable target. That specific return remains unverified.
