# Review versions

**Scoresheet is the active design.** Study Table and Decision Book are parked at their last verified builds. Each link below pins a full revision. Reopen one of these commits to see the exact checkpoint even if a branch changes later.

## First checkpoint · 14 December 2026

| Design | Code at the decision | What makes the version different | Checks on that build |
| --- | --- | --- | --- |
| A · Study Table | [#157](https://github.com/inprealpha/OpenChessCoach/pull/157) · [bd51703](https://github.com/inprealpha/OpenChessCoach/tree/bd51703a2ab81406844de20a698209de212171db) | A board and two paths through a game. Enter a variation in the score and return along the connector. | 1,206 tests and 385 browser journeys |
| B · Decision Book | [#158](https://github.com/inprealpha/OpenChessCoach/pull/158) · [a601abe](https://github.com/inprealpha/OpenChessCoach/tree/a601abe7940de0ae6a778600de1b74101e0ec114) | Learn a rule from two related positions. Try both sides of the castling example. | 1,271 tests and 395 browser journeys |
| C · Scoresheet | [#160](https://github.com/inprealpha/OpenChessCoach/pull/160) · [a392d15](https://github.com/inprealpha/OpenChessCoach/tree/a392d15fd3412aa7cefc30e64a83b285a627da2a) | Read any move beside the position, compare replies and try taking the bishop before giving check. | 1,249 tests and 382 browser journeys |

All three passed the repository’s CI and Release workflows on these revisions. Counts refer to the full Linux verification runs with the installed local Maia model and a simulated Coach. They measure software behavior. These runs do not measure how much anyone learned. No version has been merged here.

### Compare the same question

Open the Italian Game in a saved Review. At 11.Bxf7+, White checks with a bishop, but the rook can take it. The knight on f3 is still under attack. Try 11.axb4 instead, then …exf3 and Qxf3. Notice when the reply becomes visible, whether the game and the idea are distinguishable, and how easily you can return to the original board. On a short phone, open the description and use the board to follow it.

### How to resume a parked version

1. Start from the pinned commit or a newer verified build of that design. Check which changes below are already present.
2. Reuse the listed shared changes in order. Keep the design’s existing score, controls and navigation. The adapter column explains which part to implement in that design.
3. Run the targeted cases, the full CI suite and the running-app checks in the repository’s verification guide. Verify the saved game, board orientation and position after trying an alternative. Include desktop, short mobile web with browser controls, keyboard and touch.
4. Record the new commit and evidence here. Update the published preview only once it matches that commit.

## Changes after the checkpoint

A change is portable if the same chess rule, storage policy or test is meaningful across designs. A UI change needs to be fitted to the receiving design. The links below are to tested code as it becomes available.

| Change | Common behavior | Work in a different design | Verification |
| --- | --- | --- | --- |
| Review language · in progress | Name the opening only when established. Use the board to explain what changes. Give the reason for a mistake directly. | Use the receiving design’s short description, expanded note and reply labels. Keep the played reply distinct from a possible one. | Italian Game 3.Nf3, 11.Bxf7+, 12.Bg5 and the last queen capture. Check a Ruy Lopez and a quiet move with no useful observation. |

[All changes on Scoresheet since this checkpoint](https://github.com/inprealpha/OpenChessCoach/compare/a392d15fd3412aa7cefc30e64a83b285a627da2a...codex/scoresheet)
