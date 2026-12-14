# Browser worker startup

> **Release note.** [Linked checkpoints](../INDEX.md#software-checkpoints) support replay. Measurements came from development builds that may differ from those snapshots.


Both existing builds accepted 1.e4 on the Board in isolated WebKit and left it ungraded for 25 seconds. The desktop stayed connected. Table’s threaded worker answered `readyok`, then reported a WebAssembly memory fault. It reached depth 14 in partial output and never sent `bestmove`. Paper showed the same missing grade with the native Worker untouched.

The fix runs one depth-four trial on a multithreaded browser worker before accepting jobs. A failure still counts as startup failure, so the app retires that worker and uses its existing single-thread fallback. A successful trial is cleared before the first board search. Only the UCI startup code, the BrowserEngine option and two regression tests changed in each version.

| App | Run and evidence | Linux browser | Loaded builds | Board after 1.e4 | Grade wait |
|---|---|---|---|---|---:|
| Table | [Before](table.before.webkit.production.observe.json) | WebKit 26 | threaded | No grade or lines | ≥25 s |
| Table | [After](table.after.webkit.production.observe.json) | WebKit 26 | threaded → single | Best, depth 14, 5 lines | 2.84 s |
| Table | [After](table.after.chromium.production.observe.json) | Chromium 141 | threaded | Best, depth 14, 5 lines | 6.42 s |
| Table | [Before control](table.before.webkit.verify.observe.json) | WebKit 26 | single | Best, depth 10 | 0.95 s |
| Table | [After control](table.after.webkit.verify.observe.json) | WebKit 26 | single | Best, depth 10, 5 lines | 0.81 s |
| Paper | [Before (passive)](paper.before.webkit.production.plain.json) | WebKit 26 | threaded | No grade or lines | ≥25 s |
| Paper | [After](paper.after.webkit.production.observe.json) | WebKit 26 | threaded → single | Best, depth 14, 5 lines | 4.52 s |
| Paper | [After (passive)](paper.after.webkit.production.plain.json) | WebKit 26 | threaded → single | Best, depth 14, 5 lines | 7.51 s |
| Paper | [After](paper.after.chromium.production.observe.json) | Chromium 141 | threaded | Best, depth 14, 5 lines | 11.30 s |
| Paper | [After control](paper.after.webkit.verify.observe.json) | WebKit 26 | single | Best, depth 10, 5 lines | 0.15 s |

Each run used a new localhost verify fixture, its real web server, a fresh browser context and a healthy doctor result. COOP was same-origin, COEP was require-corp and the browser reported cross-origin isolation. The fixture normally forces one thread, so the production checks set only that instance’s in-memory browser engine configuration to depth 14, five lines and automatic threading. The controls kept the default one thread, depth 10 and five lines. No engine output was mocked.

Before runs served the existing dist files. After runs served separate Vite production builds from scratch copies. Static Stockfish files were linked to the matching installed assets after checking their SHA-256 hashes. Both versions used the same guard as the shared worker experiments. The passive runs used Playwright’s worker event only. Other runs also recorded a narrow list of worker messages, errors and termination. Chromium also reports internal search threads in Playwright’s worker list. The table lists each loaded build once. The linked JSON omits addresses and credentials.

Grade wait starts once the Board shows the move and ends when a grade appears in the move list. Timing depends on host load and how much of startup had already finished. It does not estimate phone speed. The guard detects this launch failure. It does not recover every crash after startup.

All eight UCI tests passed separately in each version, including the two new cases covering failed startup after `readyok` and isolation of a successful trial. Targeted lint, the shared TypeScript check and the browser-engine TypeScript check passed for both.

The [startup checker](startup.py) verifies the ten archived runs. The later [Table](https://github.com/inprealpha/OpenChessCoach/tree/bd51703a2ab81406844de20a698209de212171db) and [Paper](https://github.com/inprealpha/OpenChessCoach/tree/a392d15fd3412aa7cefc30e64a83b285a627da2a) checkouts provide implementation references. The timing observations came from earlier local builds, so the links do not identify byte-for-byte copies of the tested browsers or bundles.
