# One small runner plays Maia-3, on the phone and on the desktop

ADR 0018 gave rated opponents a person's mistakes, but only with the desktop in reach: on a phone away from home, a weakened Stockfish played. It said running Maia-3 in the browser would close that gap. We measured whether a phone can (`docs/research/maia-in-the-browser.md`).

It can, with two changes:

- **The weights in 8 bits.** 4.9 MB to download instead of 21 MB. On 3,268 real moves the opponent makes the same mistakes as with the full weights, and as often.
- **A runner written for this one model** (`packages/shared/src/maia/`) instead of onnxruntime-web, the general one the desktop used. It gives the same answers, takes under half the memory and starts in 1 to 2 seconds on a slow phone instead of 6 to 16.

So we decided:

1. **A device that keeps the app keeps the model too**, after the Engine, and a rated opponent plays by it, whether the desktop is in reach or not. While it hasn't got it, the desktop plays, and Stockfish where neither can (ADR 0018, point 3, now the last resort).
2. **The desktop uses the same runner**, so there is one, and the npm package loses its largest dependency (17.1 to 13.4 MB, and 33.8 to 19.5 MB unpacked).
3. **The desktop makes the phone's copy** from the model file it has checked, and gives it to paired devices only (`/api/maia`, ADR 0001). Nothing new is hosted.
4. **The desktop downloads the model without a Coach too**, `--coach off` included: the opponent needs it, not only the Coach.

This changes ADR 0011 (the runtime, and when the model is downloaded) and ADR 0018 (where the model plays). What the model is used for doesn't change, and the Engine still judges every move (ADR 0002). The Coach's tempting moves still come from the desktop (ADR 0007).

## Considered options

- **onnxruntime-web in the browser too.** Less code of ours. It adds 3.7 MB to the download and 175 to 250 MB of memory next to Stockfish's, on phones whose browsers close pages that use too much.
- **Fewer bits still.** 6 bits saves another 1.1 MB and moves the chances by 1.9% instead of 0.5%; at 5 bits the opponent gives up measurably more. 8 bits is the largest saving nobody could notice.
- **Always asking the desktop when it is in reach.** It would save the phone some battery, at the cost of a trip through the tunnel for every move and an opponent that changes when the connection drops.

## Consequences

- The runner knows this one network. A model with another structure needs its own code; one with the same structure needs new weights and a new name (`PACKED_NAME`).
- A phone on plain HTTP over the Wi-Fi keeps nothing, as with the Engine (ADR 0007). The desktop, which it needs there anyway, plays.
- A browser without WebAssembly SIMD (before Safari 16.4 or Chrome 91) keeps the opponents it had.
- The fast part is 637 bytes of WebAssembly, written by hand in `multiply.wat`. A test fails when the built copy differs from its source.
