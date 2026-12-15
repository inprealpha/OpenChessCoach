# Which changes belong together?

**For the full coach, choose the integrated Scoresheet branch.** It contains the twelve product PRs below. Keep its merge history so GitHub can recognize the work already in the branch. Then take [#170](https://github.com/inprealpha/OpenChessCoach/pull/170) for the latest Scoresheet controls. The command-line fix stands alone. No merge is necessary to [try the first game](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/1?view=score).

[Check an upgrade from the existing app](upgrade/README.md) · [See the desk and phone controls](versions/README.md)

## Compare the releases

| Release | What you can try | Scope against [992c048](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946) |
|---|---|---|
| **Full coaching** · [#168](https://github.com/inprealpha/OpenChessCoach/pull/168) · [25fbefa](https://github.com/inprealpha/OpenChessCoach/tree/25fbefac5865d44adf2f34b0ed95613eb7a1236c) | Save a question about a check. Replay it in a second game, return to the same draft, then try a fresh contrast in Learn. Compare two replies and see a different cue after a later miss. | 236 files. Includes the two practice records, the opening exercise, keyboard returns and the shared draw rule. |
| **Choose before revealing** · [#170](https://github.com/inprealpha/OpenChessCoach/pull/170) · [326d444](https://github.com/inprealpha/OpenChessCoach/tree/326d444d216d6250693deeba16cf0a1b1b077d36) | Explore the opponent’s reply without the next move showing. Request a suggestion, try it or make another move. Let [the saved question](versions/first-invitation.md) inform the first invitation in Practice. | Five files on top of #168. Merge after the integration. |
| **Scoresheet with Opening switch** · [#160](https://github.com/inprealpha/OpenChessCoach/pull/160) and [#164](https://github.com/inprealpha/OpenChessCoach/pull/164) | Try a move, see an automatic reply, explore both sides, then compare the same opening move after the opponent changes course. | 190 files. Includes Second look. Leaves out Read the reply and Test my reasoning. |
| **Scoresheet** · [#160](https://github.com/inprealpha/OpenChessCoach/pull/160) | Keep the board on screen, expand an explanation, switch to manual analysis, restore the same paragraph on return. | 172 files. Also includes the eight component PRs in the first group below. |
| **Practice on the existing Review** · through [#165](https://github.com/inprealpha/OpenChessCoach/pull/165) | Try question prompts, consent, fresh boards and cue changes on the earlier layout. | 83 files. The saved question does not return in an open Review. |
| **Choose a better decision to practise** · [#147](https://github.com/inprealpha/OpenChessCoach/pull/147) and [#155](https://github.com/inprealpha/OpenChessCoach/pull/155) | Try the reply you expect, then stick with the move or change it. | 25 files. The smaller of the two PRs changes the ranking of situations. Same forecast budget in [the evaluation](selection/clocked/README.md). |
| **CLI separately** · [#167](https://github.com/inprealpha/OpenChessCoach/pull/167) · [858e350](https://github.com/inprealpha/OpenChessCoach/tree/858e350b596c8d5912921fb50784e9537a15eeee) | Run doctor with a valid device token beginning with two hyphens. | Two files, independent of the other paths. |

## What only the integrated branch does

The combined build checks the game the player opened. It tries the current decision first, then scans for an eligible move by that player. A replay uses the actual reply when the question depends on a capture. It can use the same game again. The record stores no game IDs and the app does not search the whole library. A claimable draw that went unclaimed can be followed by another opportunity.

The player can turn down the suggestion, change the question, explore without saving and leave with the draft intact. The return in Learn uses a position unopened in [the current practice record](practice-pairs/README.md). Replaying the game neither spends that example nor earns a success on it.

For a [check with several answers](legal-cost/README.md), both #165 and #168 now show one defense from the existing Review when available. The player can still try every legal answer and play through what actually happened. After a queen block, the board and text show whether the bishop can take the queen and what White can take back. Only #168 also brings the chosen question into the next game the player opens.

Both versions use the played capture when the player asks directly about taking back. When a Why answer proposes another capture, the heading says **Another line**. See [the recorded move test](recorded-reply/README.md) for a case where the correct answer changes. In Scoresheet, the Board, Settings and Player Profile links inside a question also return to the original move and draft.

The last step includes 28 commits, counting merges, beyond the two component tips [#164](https://github.com/inprealpha/OpenChessCoach/pull/164) and [#165](https://github.com/inprealpha/OpenChessCoach/pull/165). Combining the two tips alone leaves out this work.

## Review in smaller pieces

| Group | PR and revision | What to inspect |
|---|---|---|
| Scoresheet components | [#138](https://github.com/inprealpha/OpenChessCoach/pull/138) · [9c506d6](https://github.com/inprealpha/OpenChessCoach/tree/9c506d611a9fe3933dea6a28d62470a631f710f1) | Sound alternatives and playable lines |
| | [#141](https://github.com/inprealpha/OpenChessCoach/pull/141) · [f46c9e9](https://github.com/inprealpha/OpenChessCoach/tree/f46c9e9f388d0392ae826c8b247d3cce9ae8b711) | Test a plan by changing sides |
| | [#146](https://github.com/inprealpha/OpenChessCoach/pull/146) · [53150f5](https://github.com/inprealpha/OpenChessCoach/tree/53150f54b78b7ee6a3f3d9bf4fb28886928442ae) | Board orientation and a single keyboard stop |
| | [#147](https://github.com/inprealpha/OpenChessCoach/pull/147) · [02ccf09](https://github.com/inprealpha/OpenChessCoach/tree/02ccf09a8dfcb36a513344898e310260c7b76de7) | Second look, including later choices without the prompt |
| | [#148](https://github.com/inprealpha/OpenChessCoach/pull/148) · [6bbe268](https://github.com/inprealpha/OpenChessCoach/tree/6bbe26894bd6f5b0d2e427610aea560cdb584f94) | Interrupt a move order |
| | [#151](https://github.com/inprealpha/OpenChessCoach/pull/151) · [5a4046a](https://github.com/inprealpha/OpenChessCoach/tree/5a4046a8ffea1567e595a068f3064468b4d24523) | Check a Why Question against legal replies |
| | [#153](https://github.com/inprealpha/OpenChessCoach/pull/153) · [7e060ba](https://github.com/inprealpha/OpenChessCoach/tree/7e060ba71dfab78b955de3ac976f6a794682e386) | Compare a decision on two boards |
| | [#155](https://github.com/inprealpha/OpenChessCoach/pull/155) · [8b8d6f4](https://github.com/inprealpha/OpenChessCoach/tree/8b8d6f41b589c04a20f184f651818716365912c0) | Use uncertainty about unlisted moves in selecting practice |
| Scoresheet | [#160](https://github.com/inprealpha/OpenChessCoach/pull/160) · [f3a6806](https://github.com/inprealpha/OpenChessCoach/tree/f3a680684e8e05b773f75f4d86960179ac80f552) | Design, navigation, trials, explanations and phone layout |
| | [#164](https://github.com/inprealpha/OpenChessCoach/pull/164) · [834a10a](https://github.com/inprealpha/OpenChessCoach/tree/834a10aa48d9fb4def927078620b0e7684528acc) | Opening switch, including offline practice |
| Local practice | [#161](https://github.com/inprealpha/OpenChessCoach/pull/161) · [64a58b7](https://github.com/inprealpha/OpenChessCoach/tree/64a58b7dbeee272f56085c3c00fc42df38732d69) | Read the reply and the next hint |
| | [#165](https://github.com/inprealpha/OpenChessCoach/pull/165) · [faeef13](https://github.com/inprealpha/OpenChessCoach/tree/faeef13504407fdfc74dc3a0ecb7025ba2b5281f) | Test my reasoning and delayed practice |

These are overlapping choices. [#164](https://github.com/inprealpha/OpenChessCoach/pull/164) targets [#160](https://github.com/inprealpha/OpenChessCoach/pull/160), [#155](https://github.com/inprealpha/OpenChessCoach/pull/155) targets [#147](https://github.com/inprealpha/OpenChessCoach/pull/147) and [#165](https://github.com/inprealpha/OpenChessCoach/pull/165) targets [#161](https://github.com/inprealpha/OpenChessCoach/pull/161), which targets [#146](https://github.com/inprealpha/OpenChessCoach/pull/146). Merging a child updates its parent branch. For a smaller rollout, check the destination and rerun CI and review on any changed parent before landing it. [#165](https://github.com/inprealpha/OpenChessCoach/pull/165) also contains [#151](https://github.com/inprealpha/OpenChessCoach/pull/151).

Check current CI, independent review, protected paths and the merge destination on GitHub. The integrated PR closes [the integration issue](https://github.com/inprealpha/OpenChessCoach/issues/163). Reconcile any remaining covered issues and PRs after merging. The two [parked designs](versions/README.md) remain separate.

[Research overview](README.md) · [Study index](INDEX.md) · [Design checkpoints](versions/README.md)
