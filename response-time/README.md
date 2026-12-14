# How long does Black take to answer?

After **11.axb4** in the sample game, Black can answer with **…exf3** from the saved Review. What happens if the player makes a different move, or the browser cannot start Stockfish right away?

I tapped **a3–b4** and **h2–h3** on the board, using [Scoresheet at 524665b](https://github.com/inprealpha/OpenChessCoach/tree/524665bc0f694febc52399369944e23225d63c6b). The second move falls outside the saved candidates and requires a search. Both moves got the legal reply **…exf3** on all 64 attempts. Reviews and Coach call records were unchanged.

## What the clock measured

All numbers below are milliseconds from **pointer release on the destination square**. “White” is the first board update showing my move and “Black” the first showing the reply. “Next frames” is a second animation-frame callback following that update. It allows a rendering opportunity. The measurement ends inside the browser. It cannot time when pixels reach someone’s eyes.

| Browser | Move | Attempt | White median | Black median | Black range | Next frames median |
|---|---|---|---:|---:|---:|---:|
| Chromium | axb4 | First | 36.4 | 629.3 | 625.0–641.4 | 635.3 |
| Chromium | axb4 | Retry | 15.9 | 616.2 | 613.7–619.0 | 619.9 |
| Chromium | h3 | First | 36.2 | 627.1 | 621.0–630.9 | 635.5 |
| Chromium | h3 | Retry | 14.8 | 615.8 | 614.7–617.5 | 619.0 |
| WebKit | axb4 | First | 38.6 | 966.2 | 636.8–1,121.2 | 1,088.2 |
| WebKit | axb4 | Retry | 17.5 | 615.8 | 614.3–623.5 | 691.8 |
| WebKit | h3 | First | 40.0 | 979.7 | 625.7–1,086.2 | 1,102.6 |
| WebKit | h3 | Retry | 19.0 | 616.5 | 613.8–625.1 | 687.8 |

Each row contains eight observations. Every first move used a separate browser context with the same pairing. Every retry used the same tab and position after pressing Retry. I reversed the order of the two moves on alternate rounds. The browser ran the release build in a 393 × 659 viewport at 3× with touch and reduced motion. Chromium 141 and WebKit 26 ran on Linux. The disposable desktop used its sample game and fake Coach. Browser Stockfish used one thread, depth 10 and five candidate lines. The [implementation](https://github.com/inprealpha/OpenChessCoach/blob/524665bc0f694febc52399369944e23225d63c6b/packages/web/src/score/auto-reply.svelte.ts) looks up an exact saved branch first and otherwise shares the search with grading.

The app deliberately separates the moves by 600 ms. The second move can arrive when both that delay and the search are complete. A quick search can therefore look as fast as a saved reply. Retries also reuse a warm page and analysis. The larger first-turn WebKit times affected both moves. These observations do not isolate the contribution of the search, worker initialization, the browser renderer or load on the host.

This was a check on one board with two moves, after a pilot on each browser. The pilot was excluded and is kept separately. Most of this sample is repeated behavior on the same machine. It cannot establish a population median, an acceptable wait for a person or performance in Safari on an iPhone. Deeper searches and a slow network can change the result.

## What if the search stalls?

In [three additional scenarios](interruption.mjs) per browser I held back the browser’s Stockfish worker script. This kept the real board, history, search path and timeout intact.

* **A stored reply still works.** Black played …exf3 after axb4 while the worker request was suspended. The app still starts a worker to grade the trial.
* **Leaving cancels the reply.** After h3 I went back to Review, released the request, and checked the original position 2.2 seconds later.
* **A late response needs permission.** After h3 the offer to get a reply reappeared with an explanation after about 12 seconds. I released the request. After 2.2 seconds White’s pawn was still on h3 with Black to move. Pressing Get reply led to …exf3. Both browsers finished with the original Review and call records intact.

The strongest evidence for the saved branch is that it still works with the worker held back. A small difference between two medians would tell us very little about that.

## Replay

Run `python3 -B check.py` here to validate the [Chromium](replies-chrome.jsonl) and [WebKit](replies-webkit.jsonl) rows, recompute the table and check the [Chromium](held-chrome.jsonl) and [WebKit](held-webkit.jsonl) interruption results. The two [pilot](pilot-chrome.jsonl) [files](pilot-webkit.jsonl) record the initial instrument checks with more simultaneous work on the host.

For a new timed run use a clean checkout at the linked revision with Node 24, `npm ci`, `npm run build` and its Playwright browsers installed. From this folder set `OCC_PATH` to the app checkout and run

```sh
export STUDY_DIR="$PWD"
cd "$OCC_PATH"
node "$STUDY_DIR/replay.mjs" chromium 8
node "$STUDY_DIR/replay.mjs" webkit 8
node "$STUDY_DIR/interruption.mjs" chromium
node "$STUDY_DIR/interruption.mjs" webkit
```

These scripts use disposable local data, require no provider account and emit JSON lines. The timed runs use fresh contexts within a single browser process per browser. The interruption runs explicitly block service workers to control the Stockfish request. Keep any new observations separate from the release.

[Study index](../INDEX.md) · [Scoresheet checkpoint](../versions/README.md)
