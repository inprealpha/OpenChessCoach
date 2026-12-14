# Review replay audit

> **Checkpoint comparison.** On [a392d15](https://github.com/inprealpha/OpenChessCoach/tree/a392d15fd3412aa7cefc30e64a83b285a627da2a) the fixed probe differs from [the earlier retest](retested.txt) in case C alone. The candidate label now reads “Black mates” after Qh4#. The raw score still reads “Black M1”.


I exercised the branch’s chess, grading, reply, and line functions with Node and fixed Engine inputs. I compared the results with [main at `992c048`](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946), ADRs 0002 and 0009, and the interface guidelines at lines 98 and 132–137. I did not run the app, start services, or make product changes. The UI findings follow the component code and the tested functions. They need an app run for acceptance under ADR 0014.

Run the [fixed-input probe](probe.mjs) from this directory using Node 24 with the installed [Paper checkout](https://github.com/inprealpha/OpenChessCoach/tree/a392d15fd3412aa7cefc30e64a83b285a627da2a).

```sh
node probe.mjs /path/to/OpenChessCoach
```

The [original observation](recorded.txt) and [subsequent replay](retested.txt) differ on G, H and J. The later caption makes the rook capture conditional, the line stops at repetition, and the captured knight is identified explicitly. D calls the low-level line editor directly, which still replaces the continuation. Testing the protection in the interface requires a browser. The original source line numbers below identify the inspected snapshot. All package references start under `packages/`. Web references without a prefix start under `web/src/score/`.

## Original failures and regression cases

1. **A different reply can be third choice.** In the 14…c4 fixture, the check ranked exd5 Best, Be2 Good and Nxd5 Good. `backend/src/reviews.ts:75–80` correctly kept Nxd5 for its changed continuation. `Scoresheet.svelte:419` had called it Stockfish’s choice. “The Coach’s check also found” now matches the evidence.
2. **Switching replies could erase later moves.** Play Qe2 Qd6 Qc4 Kh8, go back to Qd6, pick Compare replies and Nxd4. `web/src/lib/game.svelte.ts:42–46` discarded Qc4 Kh8. The guards now at `Scoresheet.svelte:101,117,462` protect this shortcut. Recheck by stepping back to both Qd6 and Qe2, then forward to Kh8.
3. **Mate on the board.** After 1.f3 e5 2.g4 Qh4#, the variation showed Black M1. The revised `Scoresheet.svelte:133–134` follows main’s `web/src/screens/Review.svelte:537` via scoreAfterPly. The helper returns “Black mates”. A separate +1.00 White evaluation correctly produced 41% for a Black Player.
4. **Discovered attacks.** From `3r2k1/8/3n4/8/8/4Q3/8/6K1 w - - 1 43`, Qd4 Nf5 and Qd4 Ne8 both uncover Rxd4. The revised `shared/src/reply-comparison.ts:21–25` correctly suppresses the single-answer question.
5. **Identical notation can refer to different pieces.** From `7k/8/8/3b4/8/8/2N1N3/3K4 b - - 0 1`, Bf3 Nd4 uses c2. After Bb3, e2 can still play Nd4. The revised `shared/src/reply-comparison.ts:84` identifies c2. Also cover Bf5 Nd4 vs Bxc2+ from `4k3/8/8/8/4b3/8/P1N5/3K4 b - - 0 1`, where the bishop captured the original knight.
6. **Draw ends the timing exercise.** From `r2qkbnr/1b1p2pp/p1p1p3/4p3/2B2B2/2N5/PPP2PPP/R2QK2R w KQkq - 97 70`, Bg5 Nf6 Qh5+ reaches 100 halfmoves. The exercise previously invited Nxh5. The revised `why-first.ts:89–91,143–147` suppresses it.

## Additional checks in the original run

- `timing.ts:138–142` described the rook taking the bishop even when the game went 11.Bxf7+ Kxf7 and only the Engine line contained Rxf7. Use conditional wording whenever replyPlayed is false.
- `score.ts:56–73` displayed Ng1 Ng8 e4 e5 after 1.Nf3 Nf6 2.Ng1 Ng8 3.Nf3 Nf6. The app declares repetition at 4…Ng8. Stop each displayed line at its first terminal position using the full game prefix.
