# Counterplay in the browser

> **Release note.** [Linked checkpoints](../INDEX.md#software-checkpoints) support replay. Measurements came from development builds that may differ from those snapshots.


The [counterplay prototype](https://github.com/inprealpha/OpenChessCoach/tree/a601abe7940de0ae6a778600de1b74101e0ec114) uses the app’s existing worker. Keep one session for the exercise.

```ts
const worker = await engine();
const session = counterplaySession((fen, options) => worker.analyse(fen, options));
```

Pass the session to discovery, proof and repair. Give each request its own AbortController. Abort on replacement or navigation, check the active request before rendering, and discard the session on exercise or worker change. Global stop also affects unrelated jobs. The ordinary board cache omits history, node budget and move restrictions.

## Why one search thread matters

Two unmodified two-thread runs of 45 matching searches agreed on the score only 7 times, and on move, score and depth only twice. The four example verdicts held, but the suggested repair changed on two boards. One thread with cleared state matched the full principal variation, score and depth for all 32 searches across the three final runs below. The 44 searches in the alternative lines also matched the single-thread baseline.

Only queued reproducible jobs switch to one thread. They clear the hash on every search. Before ordinary analysis or play resumes, the worker clears state and restores its configured thread count. Clearing after expanding the thread pool hung in Chromium. The final order passed 12 cycles with two threads and six with four. A depth-14 five-line analysis queued during a proof began after 172 ms and completed after 854 ms. A queued play request returned a legal move and the proof resumed unchanged. Ordinary multithread analysis still varies.

## Observed wall time

Headless Linux Chromium 141 and WebKit 26 on a shared two-core quota. Each row is one local run of four examples. The disposable harness used the app’s engine factory, BrowserEngine, shared grader and shipped Stockfish 18 Lite WASM. It supplied local configuration and a plain state holder. No application UI, phones or network download over Wi-Fi were measured. Load varied substantially.

| Browser and worker | Startup | First castle proof including startup | Seven-search proof after startup | Cached repeat |
|---|---:|---:|---:|---:|
| Chromium, single build | 0.30 s | 1.84 s | 1.14–1.79 s | 1.2–10.5 ms |
| Chromium, threaded build | 1.90 s | 6.08 s | 2.18–4.90 s | 1.1–7.1 ms |
| WebKit, fallback | 1.71 s | 3.37 s | 1.17–1.66 s | 2.4–6.0 ms |

A different reply or repair on the same board cost one new search (139–592 ms). Four accepted alternative first moves took six new searches apiece (1.13–1.27 s). Discovery on one already graded castle Review took 1.67 s with 14 searches. Its proof, repair and checks of the original plan on both branches required zero additional searches. Allow cancellation throughout. These samples give no upper bound on waiting time.

WebKit’s threaded worker answered readyok, then failed on its first search. A depth-four trial now lets the app retire it and start the single-thread build before accepting work. Both browsers dropped queued cancellations without a stop command and rejected running cancellations within 0.8–43 ms in the paired runs. Retries repeated only interrupted or unvisited searches. Global stop previously cached a 5,877-node result under a 150,000-node request. The patched worker rejected a 6,593-node interruption and the retry performed all seven searches. Under heavier contention a further global stop took 169 ms and the uncached retry took 6.09 s. It returned the same seven results as a fresh session.

[Browser startup regression and the Table and Paper app checks](browser-startup.md)

## Verify the archived measurements

From this directory, use Python 3.10 or later. These commands use the standard library.

```sh
python3 -B timings.py
python3 -B startup.py
```

[The timing checker](timings.py) reads [19 compact traces](timings.json.gz). Each entry keeps the measured milliseconds, search counts, ordered search signatures and selected checks. A signature records the first move, score and depth. The checker compares variations and move restrictions as well. The words `prodplain`, `prod` and `single` refer to the production single build, production threaded build with fallback, and earlier single-thread control. The [startup checker](startup.py) uses the ten separately linked application observations. The original browser harness and local servers are outside this package. These checks verify recorded measurements. Timing on a new host requires a new run.
