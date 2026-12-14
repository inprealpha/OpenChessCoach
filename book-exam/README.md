# Does the move change my plan?

> **Replay with [0b778b9](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce).** Its single-threaded probe matched the five recorded cases and knight count. The [later implementation](../transfer/revisions.md) also changed a repair rule. The initial and revised versions in this chapter both precede that change.


I tested the original and revised versions of the generator and grader. I used Stockfish 18 Lite with one thread, fresh hashes, available game histories and 150,000 nodes per grading search. Further checks used the app’s Move Grade formula, Lite at depths 10 and 14 with five lines, and Stockfish 18’s full network at 300,000 nodes. The full network shares engine code with Lite. The cases were selected to find weaknesses. They cannot estimate how often these problems occur or what people learn.

## The useful lesson

The castling example makes a real distinction visible. After 9...d6 White can castle. After 9...d5 the bishop on c4 is in danger. Both 10...dxc4 and 10...Bxc3 work against 10.O-O. The feedback for the second move only names the knight on c3. The Engine already supplies **11.bxc3 dxc4**. Playing out those two moves shows why the exchange matters. A player can then try 10.Bd3.

In the knight example, all 33 legal first moves let White play the knight from f3 to g5. In 22 cases the queen on d8 could take it. The original grader accepted that same reply after 18 different first moves, including ...a6, ...Rb8 and ...Nb8. The revised grader accepts 17 of those 33. These can be valid. The point is that **...Nf6 blocks the queen’s diagonal**. Show the pair and ask the player to find the blocker. Test the idea later with an unfamiliar game, sometimes leaving the plan sound, before showing a hint.

## What changed

| Tested line | Verdict before → after | Check |
|---|---|---|
| 4...d5 5.Ng5 dxc4 | Accepted → rejected | The first move is a Mistake by the same scores, −42 to −166. Both conventional Review depths agree. |
| 4...Nd4 5.Ng5 d5 | Accepted → rejected | First move Good. The reply scores +137 against +433 for ...Qxg5. The app rates it Blunder. Both Review depths agree, as does the full network at +180 vs +476. |
| 25...Qc6 26.Qf1 d3 | Accepted → rejected | A generated Review. The actual game ended with 26...Qh1#. The proposed ...d3 leaves a large advantage but misses mate in one. |
| 7.Bb5 a6 8.Bxc6 | Rejected → accepted | White found the best reply and ...a6 grades Mistake. The old rule added +42 for Black’s best alternative and +107 for White’s reply, giving 149 against its 170 threshold. The separate forced score of −103 for ...a6 gives a 145-centipawn loss when compared directly with +42. |

The revision compares the first move and the reply to each side’s best option. It also checks that the original plan fails and the proposed repair passes on that branch. In 24 targeted submissions, it rejected nine costly first moves or replies, accepted two previously missed best replies and kept 13 valid solutions. All 15 accepted branches rejected the original plan and accepted the suggested repair. The controlled conflict now yields an uncertain proof.

I replayed real single-thread searches keyed by position, complete history, limits and move restrictions, running any missing searches live. I repeated the four table cases plus the castling alternative with a fresh Engine. All five matched. In ten deliberately selected complete Reviews, the revised generator offered seven exercises. All seven passed their own proof and repair checks, accepted the plan on the playable branch and rejected it on the costly branch. The shared session needed no further searches to check those answers. A browser with multiple Engine threads and human outcomes remain untested.

## Reproduce

Use Node 24 and the [counterplay revision](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce), with its lockfile dependencies installed. The ordinary base checkout lacks the counterplay module. Set the absolute path to this chapter and run from the repository root.

```sh
CHAPTER=/absolute/path/to/book-exam
node "$CHAPTER/probe.mjs" --count
node "$CHAPTER/consistency.mjs"
```

The [live probe](probe.mjs) uses three built-in examples and an isolated public Lichess position. Only the latter begins directly at its supplied FEN, without earlier moves. It prints five cases and an exhaustive knight count. Compare the [recorded rerun](live.txt) with the [earlier prototype](original.txt). The [conflict check](consistency.mjs) supplies deliberately inconsistent scores. It rejects accepting the same plan as its own repair. I did not observe this artificial conflict in the live sample.

The [24 submissions](submissions.txt), [ten generator trials](generated.txt), [first-move checks](first-moves.txt), [reply checks](depth-checks.txt) and [full-network checks](full-network.txt) are earlier transcripts. The 24 rows include nine changes from accepted to rejected, two from rejected to accepted and thirteen unchanged acceptances. The generator log compares search counts immediately before and after the proof. The original prototype and its full review histories are outside the release. Only the five focused trials, knight count and controlled conflict are directly rerunnable here.
