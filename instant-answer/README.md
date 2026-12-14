# Immediate feedback on the four examples

> **Replay with [0b778b9](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce).** This earlier implementation reproduces all five archived browser traces using the stored searches. The [later grader](../transfer/revisions.md) changes which repairs qualify.


Keep the [shared counterplay grader](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce/packages/shared/src) unchanged. Prepare the Stockfish readings for every reachable submission once, when publishing a new set of examples. Load the data with the exercise, before taking input. The browser still checks the legal game history, repetition, each submitted move, score margins, conflicts and the caption. An unfamiliar request goes to the existing browser Engine.

All four examples together use **18,600 bytes gzip** (119,388 bytes raw, 13,550 bytes Brotli). It covers all 3,460 legal proofs, 987 reachable repairs and 493 combinations of accepted proofs and repairs. No worker started in either complete local browser run. A smaller version with only the four model lines took 1,023 bytes and left a conspicuous delay on alternatives. In Chromium the four model proofs took 0.7–2.1 ms with that smaller set. A correct alternative from the guard position took 4.2 s.

## What the player can do

| Example | Legal proofs | Accepted proofs | Different first moves among accepted proofs | Accepted repairs / submitted repairs |
|---|---:|---:|---:|---:|
| Castle | 925 | 2 | 1 | 5 / 33 |
| Guard | 1,317 | 5 | 5 | 35 / 166 |
| Bishop | 174 | 1 | 1 | 9 / 34 |
| Knight | 1,044 | 24 | 21 | 397 / 754 |

A proof here is an opponent move followed by the fixed plan and a legal reply. The same repair may work after several accepted replies. The table counts each repair once per opponent move. The grader accepted 32 proofs, rejected 3,312 and left 116 unscored. It provided a short comparison on 471 of 493 pairs. These counts describe the original Engine and thresholds on four public Lichess positions. They say nothing about what moves people tend to choose.

In the guard position, d4 a6 dxc5 works as well as Na4 a6 Nxc5. Black can answer the first idea with exd4 instead of a6. In the knight position both Nxc4 and Qxg5 work after Na5 Ng5. In the castle position, both Bxc3 and dxc4 pass after d5 O-O. All five repairs after Bxc3 pass without a short caption.

## Local browser measurements

Playwright ran headlessly on Linux with Stockfish 18 Lite WASM from npm version 18.0.8. Runs were limited to one CPU at low priority. Host contention varied. Each browser checked the four example lines, three alternate lines and three negative cases. Cold checks used a new single-thread worker for every case. Warm checks reused one worker with an unrelated depth-nine, three-line search between cases. The production threaded worker switches to one thread for reproducible checks.

| Run | Live searches | Exact matches with cold Chromium including score, depth and full variation | Matching complete results |
|---|---:|---:|---:|
| Chromium single, cold | 66 | 66/66 | 10/10 |
| Chromium single, reproducible only | 66 | 66/66 | 10/10 |
| Chromium single, clear hash only | 66 | 66/66 | 10/10 |
| Chromium single, neither control | 67 | 1/66 comparable | 9/10 |
| Chromium threaded, ordinary isolated grading | 66 | 66/66 | 10/10 |
| Chromium threaded, 33 prepared readings and live fallback | 25 | 25/25 | 10/10 |
| WebKit single, cold | 66 | 66/66 | 10/10 |
| WebKit single, reproducible only | 66 | 66/66 | 10/10 |
| Chromium and WebKit, complete preparation | 0 | No live comparison needed | 10/10 each |

Turning off clearHash alone still clears state because reproducible requests do that too. With both controls off, only six of 66 comparable scores matched. Stockfish suggested Bb3 in place of Bd3 in the castle position. This required one extra search. All ten proof status and reason pairs still agreed. Keep both flags and the fixed-node contract. Single-thread clearHash alone does not cover threading or interruption.

| Browser | Four cold proof times after worker startup | Four prepared proof times | All legal proofs, median / p95 | All reachable repairs, median / p95 |
|---|---:|---:|---:|---:|
| Chromium 141 | 2.30–2.52 s | 0.7–23.4 ms | 0.33 / 1.075 ms | 0.22 / 1.085 ms |
| WebKit 26 | 2.94–4.58 s | 22.1–72.8 ms | 0.40 / 1.56 ms | 0.28 / 1.16 ms |

The first two timing columns include session creation. The last two use an exercise session and measure individual grader calls. The slowest individual proof in the sweep took 12.07 ms in Chromium and 39.7 ms in WebKit. Separate local gzip transfer and JSON parsing took 5.3 ms in Chromium and 18.7 ms in WebKit. Both browser sweeps produced the same SHA-256 as Node over all serialized results, including rejections, uncertainty and optional captions. This verifies the grader with prepared inputs across browsers. The ten cases per control verify live Engine equality on a sample. No phone, network over Wi-Fi, app screen, learning improvement or battery usage was measured.

## Effect of the later grading rule

The [Decision Book checkpoint](https://github.com/inprealpha/OpenChessCoach/tree/a601abe7940de0ae6a778600de1b74101e0ec114) evaluated the same 3,460 proofs and 987 possible repairs from the prepared readings. It still accepted 32 proofs and withheld a verdict on 116. It accepted 261 repairs, down from 446. This left 298 accepted combinations, compared with 493 before. It supplied captions for 297 of those 298 combinations. Comparing that fraction with 471 of 493 mixes a change in grading with a change in which combinations remain.

Run `node verify.mjs "$LATER" readings.json.gz` here with `LATER` pointing to that checkout to print its per-example counts. Leave out the archived browser traces in this comparison. Those traces check exact earlier wording and verdicts. The [caption experiment](../doublecapture/README.md) compares the two feedback functions on the same 298 accepted combinations. It isolates 13 additional captions. The elapsed times above are historical.

## Cost and integration

* The full file stores 3,397 distinct readings of 150,000 requested nodes each. Regenerating it from scratch spends roughly 510 million requested nodes. On requested nodes alone the cost is about 103 complete passes through the four examples. The existing session already saves completed searches during retries. The savings come on first attempts and across sessions. Do not start a worker just to warm these answers.
* [example-session.ts](example-session.ts) wraps the existing session. Supply the bundled readings and an independently computed build fingerprint. Start with the example name and a **lazy** fallback. A digest mismatch selects ordinary live grading for the session. Unknown positions, histories, node budgets and move restrictions miss independently. Only this grader can consume the one-move projection of the Engine’s variation.
* Keep the data and code in the same versioned exercise chunk. Derive the fingerprint from the exact shipped worker assets and UCI driver during the build. The harness serves the matching npm files. For production, compare the packaged worker bytes. Rerun the coverage check on any example or grading change. Review the adapter if the grader ever needs more than the top move, score and depth. A missing or incompatible file should disable preparation. Regenerate when the Engine or set of required searches changes.
* Load before taking input. No request, search, hint or prefetch should depend on a selection or hover. Grade only after submission. Keep the returned repair hidden until the player asks or tries one. The full set removes the seconds-long worker timing difference on currently reachable submissions. Client code remains inspectable and local processing time varies. There is no secrecy or cryptographic timing guarantee.
* Continue to allocate a session per exercise and Engine, pass each request its own AbortSignal, check the current request before rendering, and discard sessions on navigation or worker replacement. Never take readings or fingerprints from a saved Review or URL. Continue to use the live session for saved Reviews and the existing desktop checks for Coach facts.

```ts
const forExample = prepareExamples(counterplaySession, packagedEngineDigest, readings);
const session = forExample(name, async (fen, opts) => (await engine()).analyse(fen, opts));
const proof = await checkCounterplay(card, first, reply, session, signal);
```

## Reproduce

Use Node 24 and a clean [checkout](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce) with its locked dependencies installed. Set TURN to its absolute path. Run from this directory. No app or account is required.

```sh
node verify.mjs "$TURN" readings.json.gz chromium-controls.json.gz chromium-mixed.json.gz webkit-controls.json.gz chromium-local.json.gz webkit-local.json.gz
node guards.mjs "$TURN" defaults.json.gz
```

The first command replays every reachable submission against the included data and checks the archived browser readings. The readings were collected across deterministic single-thread runs and repacked by replaying the recorded searches through the same generator. The second tests stale or spoofed contexts, cancellation and the real Engine on a held-out answer. To regenerate with Stockfish, allow several minutes on one CPU.

```sh
node generate.mjs "$TURN" new.json.gz
node generate.mjs "$TURN" small.json.gz --defaults
node verify.mjs "$TURN" new.json.gz chromium-local.json.gz webkit-local.json.gz
```

For new browser traces, install Chromium and WebKit for the checkout’s Playwright version. The harness uses a temporary loopback page with the checkout’s BrowserEngine and actual worker assets. No requests leave that page for chess analysis.

```sh
node browser.mjs "$TURN" readings.json.gz chromium 1 cold,no-clear,clear-only,neither new-controls.json.gz
node browser.mjs "$TURN" defaults.json.gz chromium 2 warm,partial new-mixed.json.gz
node browser.mjs "$TURN" readings.json.gz webkit 1 cold,no-clear new-webkit.json.gz
node browser.mjs "$TURN" readings.json.gz chromium 1 book new-chromium-local.json.gz
node browser.mjs "$TURN" readings.json.gz webkit 1 book new-webkit-local.json.gz
node verify.mjs "$TURN" readings.json.gz new-controls.json.gz new-mixed.json.gz new-webkit.json.gz new-chromium-local.json.gz new-webkit-local.json.gz
```

The earlier control runs supplied the data to the page before measurement. The final local runs and the included harness load it once from loopback. Both versions exclude that step from grading times. The controls deliberately disable options only inside this experiment.
