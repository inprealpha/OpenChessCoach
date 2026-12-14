# Teaching the difference between legal and good

This prototype used [OpenChessCoach at `992c048`](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946) with Node 24. No provider calls, live app changes or human study. Questions, planning examples and response patterns are authored demonstrations. Observed data are chess positions, exact legal continuations, Engine responses, prompt lengths and code behavior. The scripts read OpenChessCoach through the environment variable `OCC_PATH`.

## A worked example

Lichess puzzle F8NkT. At Stockfish 18 lite single-thread, depth 14, MultiPV 5, 15…Ba6 was a Blunder. After 16.Nf6+, 16…gxf6 is Good. All three legal replies (Bxf6, gxf6, Kh8) allow Qh7#. Every reply and finish was present in Engine output and checked by enumeration. Rewind to 15…g6, the engine’s Best move. Its ordinary candidate record leaves the explanation blank. Replay Nf6+ and Bxf6. The pawn now occupies g6, blocking the queen’s path from d3 to h7. This checks one threat only. It makes no claim the threat remains White's best play after g6.

Illustrative Coach turn to “How can gxf6 be Good if I get mated immediately?”

> Good compares your choice with the alternatives. All three replies allow Qh7#. Go back to your bishop move. Can you close the queen’s path from d3 to h7?

The tested Coach can look forward with `ask_engine` but cannot rewind from that FEN. Require a trusted game branch before offering an earlier decision. Keep the answer hidden until a Player attempts it or asks. No diagnosis from a single miss.

## Results and controls

- scan.mjs → scan.json and rows.json. Enumerated ordinary captures of the last moved piece after every solution-side ply in all 959 bundled CC0 Puzzles. Excludes promotion choices and en passant. All 1,221 generated probes including mates matched the app rules and a second hand-written ray/jump check. Of 1,071 nonterminal probes, 792 legal, 173 unsafe king, 55 unresolved check and 51 newly exposed line. These are possible questions, never observed errors. existing.mjs compares the real Board's illegalReason. It explains all 279 illegal cases but names the attacker in 15. In 73 another piece can legally take. Extend the current helper.
- coverage.mjs → coverage.json. Thirty initial-ply groups include opposite legality with identical previous SAN, side, capturing piece, source, destination and target role. Positions differ in other ways. In eight ordinary game fixtures only 5/400 nonterminal positions after moves offered any such impossible capture, none of 23 Mistakes/Blunders. Use on demand. Eight of 65 Inaccuracy-or-worse positions had the same top reply to actual and best. A common reply alone cannot explain the difference.
- closes.mjs → closes.json. Of 233 two-move mating finishes, 49 had multiple defenses. In 33 the same finishing move mates after every defense, in 16 another mate is needed on at least one branch. Median 70 microseconds and p95 484 on this shared host checking only the listed finisher across those 49 boards, excluding other moves, Engine search or network.
- probe-engine.mjs → engine-10-pawns.json and selected depth 14 file. WN44v gxf6 changes Blunder to Inaccuracy from depth 10 to 14. At depth 14 Best Qxf6 and gxf6 both show Rxh8+ Kd7 Rxa8 a6. The two rooks fall in both lines. Do not teach their loss as the distinguishing cause. A repeated evaluation difference does not supply a causal explanation.
- discovery.mjs → discovery.json. Twelve distinct games with Nf6+ and apparent Black g7-pawn capture on f6. Exhaustively checked 32 defenses and 1,277 following moves. One pin (QNkn5), one remaining check (n7i9N), eight legal but every defense allows mate in one (F8NkT among them), two legal with no immediate mate after taking (TTWED, WN44v). A finite decision tree distinguishes six invented answer patterns in 2.67 prompts on average under a uniform noiseless prior. With 10% independent answer flips, matched pattern likelihood is 75.6% versus 76.68% with four fixed types and 64.8% with the best fixed three. This is identifiability of toy patterns, no evidence of diagnosis, teaching or durable improvement. The two rare illegal cases make same-surface held-out reuse impossible. Use a different game family to check transfer.
- context.mjs and rewind.mjs → context.json and rewind-14.json. Immediate F8NkT Why Question prompts 9,909 system + 2,335 Think deeper + 2,242 user characters including the 1,797-character brief. Asking about Bxf6 adds 1,752 characters and one search. Omits Maia, wrappers and schema. It cannot answer the prior-position question.
- menu.mjs and stress.mjs → menu.json and stress.json. A constrained action menu, guarded deterministic responses, no live model. Median 635 characters for a narrower routing task versus 14,480 for the full app task. Character counts are neither token nor dollar measurements. Favorable authored cases let frozen keyword rules match 24/27 supported prompts. A deliberately adversarial paraphrase set yields 8/22 matched, 7 wrong, 7 abstentions and 4/4 irrelevant questions wrongly accepted. Neither set estimates natural frequency. Semantically reversed “I know gxf6 is legal. I’m asking about the grade.” vs “I know the grade. I’m asking if gxf6 is legal.” motivates testing a language model on actual opt-in questions.

## Recommendation

A useful agent proposes a falsifiable teaching distinction and retrieves discriminating positions offline. The host checks every line, tests the same threat against a sound alternative, and can reject a claimed cause. Online, start with a Player-selected action or demonstrated move, offer optional interpretation for genuinely ambiguous free text, and keep the permitted actions, evidence and spoiler rules in the host. Measure against one-tap alternatives using first unaided responses on unseen balanced positions days later and matched opportunities in later games. Avoid claiming that a programmatic proof or a better answer constitutes learning.

## Reproduce

With Node 24, run `node check-routes.mjs` from this directory to check the two frozen files and recompute both keyword rules on 58 authored prompts. Run `python3 -B ../field-checks/boards.py` with `chess==1.11.2` to check the [12 knight positions](discovery.json) and [earlier decisions](rewind-14.json) independently.

For the full experiment, install the application's locked dependencies with `npm ci` in the linked checkout. Work in a disposable copy of this chapter with `OpenChessCoach` as its sibling, or point `OCC_PATH` to that checkout. The first step generates `rows.json`, which is required by the later steps. The engine probes use local Stockfish 18 Lite. Existing result files in the working copy will be replaced. Timings vary with system load.

```sh
node scan.mjs
node existing.mjs
node coverage.mjs
node closes.mjs
node discovery.mjs
node probe-engine.mjs
DEPTH=14 node probe-engine.mjs QNkn5 n7i9N WN44v F8NkT TTWED G8Tkd 5faJv AglVM
DEPTH=14 node rewind.mjs
node context.mjs
node menu.mjs
node stress.mjs
```


The 959 puzzle inputs come from [Lichess contributors under CC0](https://database.lichess.org/#puzzles) via the two puzzle files in the linked checkout. The eight game fixtures come from the same checkout. These reports keep public puzzle keys and omit direct game links. The release scripts suppress game links and fixture sites when writing records. The two intermediate files `rows.json` and `fixture-probes.json` are regenerated locally.

Run `python3 -B ../field-checks/puzzles.py` to trace the generated questions back to the [archived puzzle positions](../coach-studio/puzzles.json). Run `python3 -B ../field-checks/patterns.py` to score the [authored answer patterns](discovery.json) with exact arithmetic and check the best attainable accuracy within each question budget.

[Four questions about a check](../personal-protocol/README.md) · [Other checks](../field-checks/README.md)
