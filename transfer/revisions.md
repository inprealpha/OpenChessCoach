# Do the shortcuts survive a stricter grader?

[Transfer study](README.md) · [Paired results](comparison.json) · [Replay script](compare-revisions.mjs)

**A solver that never saw the plan still passed 60 of the original 144 cards under the later rule.** The earlier grader gave it 65 passes. Keep the version with the score. These are two evaluations of the same submissions. We held the boards, game histories, three proposed moves from each solver and archived searches fixed.

| Cards and grading rule | Rules alone, plan hidden | One search, plan hidden | Same search, plan visible |
|---|---:|---:|---:|
| All 144, earlier | 65 | 80 | 122 |
| All 144, later | 60 | 76 | 117 |
| Same 135 eligible under both rules, earlier | 62 | 74 | 114 |
| Same 135 eligible under both rules, later | 57 | 71 | 110 |

On the original 144 cards, the plan-visible solver passed 41 more cards than the other search-assisted solver under the later rule. It lost none in the paired comparison. On the 135 that retained all four checks, that advantage was 39. The nine exclusions were identified after seeing the changed grades. Neither comparison estimates how many exercises the revised generator would find in the original 256 games.

## What changed

The [earlier implementation](https://github.com/inprealpha/OpenChessCoach/blob/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce/packages/shared/src/counterplay-search.ts) accepted a legal repair within 90 centipawns of the best score. The [Decision Book checkpoint](https://github.com/inprealpha/OpenChessCoach/blob/a601abe7940de0ae6a778600de1b74101e0ec114/packages/shared/src/counterplay-search.ts) also requires a Good or Best grade. Near equality a smaller gap can count as an Inaccuracy. Both versions compare a search restricted to the move with an unrestricted search. When those searches name the same move but disagree enough to fail the threshold, the grader withholds the verdict.

- Each original card required an accepted setup and punishment, an accepted repair, a rejected plan after the dangerous setup and an accepted plan after the other setup. Eight plans on that second board became unacceptable. One further card lost confirmation of its leading repair, which left both the proof and the repair uncertain. All 144 plans after the dangerous setup remained rejected.
- Among the original passes, the later rule rejected five repairs by the rules-only solver, three by the search-assisted solver with the plan hidden and four by the solver with the plan visible. Each search-assisted solver also lost one pass at the proof stage. The replay verifies that the affected repairs, including the leading repair required for a proof, were inside the 90-centipawn margin and graded Inaccuracy. An uncertain answer received no full pass in this diagnostic.
- Trying the stored repair after the other setup is a separate test. It yielded 70 accepted, 53 costly and 21 illegal moves under the earlier rule. With the later grade requirement, 18 accepted moves became costly. The totals became 52, 71 and 21.

## Feedback changed too

The [earlier captions](https://github.com/inprealpha/OpenChessCoach/blob/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce/packages/shared/src/counterplay-feedback.ts) matched all 244 archived submissions, including abstentions. The later implementation reworded 63 of 144 stored examples, 41 of 88 alternatives and four of twelve built-in example lines. One more built-in line gained a caption. The lines that already had captions kept their continuations. The total rose from 210 immediate captions to 211 and from 235 captions after optional checks to 236. Both used 51 extra searches.

This check calls the feedback function on the same 244 archived submissions regardless of whether they still pass. It isolates the change in the text and its coverage. A live lesson should display that feedback only after a successful proof and repair.

## Replay both versions

For an arithmetic check with Python alone, run `python3 -B check_comparison.py` in the public chapter. It compares the archived totals with the public diagrams and checks the consistency of the two summaries. The [script](check_comparison.py) cannot regrade moves without the histories.

Use Node 24 with the locked dependencies in two local checkouts, [0b778b9](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce) and [a601abe](https://github.com/inprealpha/OpenChessCoach/tree/a601abe7940de0ae6a778600de1b74101e0ec114). The earlier revision was found by comparing archived results with the code history. It reproduces the observations. The exact working tree used for the historical run was unrecorded.

[Restore the local inputs](../REPLAY.md#history-dependent-replays) and run the following in the private copy of this chapter.

```sh
export OPEN_CHESS_COACH=/path/to/0b778b9
node replay.mjs --recorded
node check-feedback.mjs
node compare-revisions.mjs original
export OPEN_CHESS_COACH=/path/to/a601abe
node compare-revisions.mjs checkpoint
```

The strict historical checks assert exact grades and wording, so those first two commands should fail against the later build. The comparison reads frozen solver moves and checks its totals against [the paired results](comparison.json). It issues fewer recorded requests than the strict replay, which also regenerates the shortlists. To print totals without checking them against a named snapshot, use `node compare-revisions.mjs report`. The diagnostic still checks the explanation for lost approvals and stops on an unknown search request.

With the earlier checkout, the [supply replay](README.md#rebuild-the-exercise-selection) also reproduced all 256 selection decisions using cached game grades. That check uses the 4,059 stored discovery searches. The 1,959 grading searches overlap them. Adding the two totals would count some requests twice. These checks reuse the original readings. A separate fresh single-threaded Stockfish 18 Lite replay of all 144 selected cards at the earlier revision also matched the shortlists, verdicts and conditional continuations. The discovery stage used recorded searches. Other builds or budgets can disagree.
