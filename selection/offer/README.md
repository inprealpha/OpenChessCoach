# When does Second look use Maia?

> **Release note.** [Linked checkpoints](../../INDEX.md#software-checkpoints) support replay. Measurements came from development builds that may differ from those snapshots.


**A new Review with a key moment can load Maia for Second look.** The desktop checks the installed file at startup. The first key moment requests a forecast and loads the model into memory. A later Review reuses it. After a restart, reopening an existing Review leaves Maia unloaded and Second look falls back to the first shortlisted turn.

The [backend check](check.mjs) reproduced that sequence in eight fresh processes. All 24 offers made after Maia loaded used four local forecasts each. None of the 32 reopens made another prediction. Selecting a turn used no Engine search or Coach call.

A shorter example shows why the distinction matters. White had no key moments in the first 19 plies of the sample game at verification depth. Reviewing just that line left a cold model unloaded, so Second look offered ply 15. With Maia already loaded, the new rule selected ply 19. The earlier rule would favor ply 15. This check measures which turn appears. It cannot establish learning.

## Elapsed milliseconds

| Action | Runs | p50 | p95 |
| --- | ---: | ---: | ---: |
| Start the local test server and pair a device | 8 | 36.9 | 115.4 |
| Check the installed model file at startup | 8 | 16.2 | 35.9 |
| First Maia request during a new Review, including model load | 8 | 839.1 | 1605.4 |
| Maia request during the next Review | 8 | 40.4 | 102.4 |
| Second look after restart with the saved Review | 8 | 10.8 | 23.0 |
| Second look after making the same Review afresh | 8 | 195.5 | 381.4 |
| Time inside its four local requests combined | 8 | 187.3 | 364.8 |
| Second look after the next Review, as Black | 8 | 151.9 | 211.4 |
| Second look on the short example with Maia loaded | 8 | 127.5 | 205.1 |
| Reopen an unanswered turn | 32 | 3.6 | 33.1 |

For the same game, the paired difference between a warm offer and the fallback was **186.7 ms** at p50 and **364.5 ms** at p95. This compares the four forecasts with a fallback that skips them. Both ranking formulas use the same four forecasts here. The timing check did not compare the two formulas.

## Reproduce

Use Node 24.22.3, the [selector checkout](https://github.com/inprealpha/OpenChessCoach/tree/a61b1792f0290c197f643afa5501ac3bcd6854f7) with its locked dependencies installed, and the [Maia-3 5M asset](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx) already on disk.

```sh
node check.mjs /path/to/OpenChessCoach /path/to/maia3-5m.onnx 8
```

The script checks input hashes, pairs with disposable local servers and uses the ordinary import, Review and practice requests. It uses the app’s sample game and two shorter prefixes, the default settings, an unrated profile (1500 for both sides) and a fake Coach. Stockfish 18 Lite at depth 10 and Maia each use one thread. The desktop normally uses depth 14 and can use more threads. The setup process creates a saved Review and checks the no-key-moment case separately. No explicit warm-up, account or download is needed.

[Aggregate timings](timing.json) are from one shared Linux x64 environment with two CPUs available. Startup excludes launching Node, importing libraries and copying the test files. The nearest-rank p95 for eight runs is the maximum. Reopens are grouped within launches. Engine work can overlap the first model load. Later Reviews of shorter prefixes benefit from cached Engine searches. These local WebSocket times exclude browser rendering and network transit to a phone.
