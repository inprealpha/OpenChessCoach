# What changes after the exchange?

The same capture can be legal after both plans. The useful question is which piece can take back one move later. The comparison now checks that question on both boards, including every immediate recapture in the exchange. The Engine still decides whether a submitted line and its replacement pass.

## Two examples

In the a-pawn example, White starts with **7.Bb5**. The knight on c6 guards e5. Both plans allow White to take it.

| Black’s plan | White’s capture | All Black recaptures | Can Black recapture after 9.Nxe5? |
|---|---|---|---|
| 7…a6 | 8.Bxc6 | 8…bxc6 or 8…dxc6 | Neither line allows it. |
| 7…d6 | 8.Bxc6 | 8…bxc6 | The pawn on d6 can play 9…dxe5. |

The comparison marks **e5** on both boards. Before the exchange, the knight must be the only legal recapturer in the original line. The new move must add exactly one defender. After every immediate recapture on c6, that new defender must be the only one left in the repaired line. These tests use legal moves, so an absolute pin can invalidate a proposed explanation.

In the castling example, **9…d5 10.O-O Bxc3 11.bxc3** still allows **11…dxc4**. After **9…d5 10.Bd3 Bxc3+ 11.bxc3**, no move takes the bishop on d3. The check sign belongs to the second line only. The comparison tracks the bishop from c4 to d3.

Each caption describes a conditional board fact. It makes no claim that the exchange is forced, that a recapture is best, or that the illustrated difference fully explains the Engine’s evaluation. The added captions supply no moves to a “Play” button.

## Coverage

The replay uses the same [stricter repair grader](../transfer/revisions.md) for both versions. The [prepared-answer study](../instant-answer/README.md) reported 493 accepted combinations with the earlier grader. Here the grader stays fixed while the feedback changes. It tried 3,460 legal proof submissions and 987 legal repair submissions, forming 298 combinations for which both passed.

| Public example | Accepted combinations | Previous captions | New captions added | Now covered |
|---|---:|---:|---:|---:|
| Castling | 10 | 5 | 5 | 10 |
| The a-pawn | 24 | 15 | 8 | 23 |
| A rook check | 6 | 6 | 0 | 6 |
| The knight | 258 | 258 | 0 | 258 |
| **Total** | **298** | **284** | **13** | **297** |

All 284 earlier results matched exactly, including 34 that use an existing checked continuation. The additional 13 cover six cases of a second defender, five cases of a bishop moving out of reach, and two cases of taking the attacker first. The optional checked path also returned each of these 13 without an Engine call.

Four of the 32 accepted setup-and-reply pairs originally had at least one unexplained repair. One pair still does. After **7.Bb5 Nd4**, the bishop no longer takes a knight on c6, but the knight can be taken on d4 and Nxe5 still allows no immediate recapture. The comparison keeps both graded lines available without assigning a reason.

The examples repeat a small number of positions. The knight alone contributes 258 combinations. As a separate control, the replay paired each non-top move in eight public fixture games with the top option on the same board. It tested the recorded game reply and the top reply once each, deduplicating identical replies. Across 244 decisions and 396 comparisons, the nine existing instant captions stayed unchanged and the new rules added none. These controls did not undergo the counterplay grading searches. This study measures coverage on the four examples only. It does not measure how often the patterns occur in Players’ games or how much anyone learned.

## Cost

The local timing sample alternated both functions for 12 passes over the 14 original gaps, giving 168 calls per version. Each call included history validation. Median process CPU time rose from 0.94 to 1.37 milliseconds. The 95th percentile rose from 1.83 to 2.47 milliseconds. Elapsed times on the shared host varied much more, with 95th percentiles of 9.75 and 41.59 milliseconds. These are Node measurements under load. Browser latency remains unmeasured.

## Reproduction

Use Node 24 with [OpenChessCoach at a673134](https://github.com/inprealpha/OpenChessCoach/tree/a67313484a08f2543167be3354144a117e0d2987) and its locked dependencies installed. The first command reuses the original [3,397 stored searches](../instant-answer/readings.json.gz) in memory. The second uses the 3,339 in that checkout. Save the output outside the release.

```sh
node compare.mjs /path/to/OpenChessCoach --archived > /path/to/private/replay.json
node compare.mjs /path/to/OpenChessCoach > /path/to/private/refreshed.json
```

The script loads the saved example readings and fails on a missing reading. It compares the earlier feedback module in `before.ts` with the current module while reusing the same history checks, grader and board rules. `results.json` records the module hashes, Engine build identifier, prepared-data digest, full set of changed or unresolved cases and timing sample. The replay with archived readings matched the recorded output apart from timing. With the refreshed readings the prepared-data digest and count changed. All grades, coverage totals, named differences and controls still agreed. The replay omits game links if any new control case is found.

For the focused repository tests, from the checkout run

```sh
node_modules/.bin/vitest run --maxWorkers=1 packages/shared/test/counterplay-feedback.test.ts packages/shared/test/counterplay-contrast.test.ts packages/web/test/prepared.test.ts
```

All 32 tests passed in the recorded run. Targeted ESLint and the shared TypeScript check passed. These checks cover the shared logic and prepared data. They do not test a browser or establish a learning outcome.

The example and fixture games come from the repository’s public Lichess data (CC0). The earlier feedback module is copied from OpenChessCoach under GPL-3.0-or-later.
