# Can a phone run Maia-3 itself?

A one-off measurement, 23 December 2026, before building it (#238). With the desktop in reach, a rated opponent makes a person's mistakes (`human-opponent.md`). Away from it, a weakened Stockfish played instead.

## Short answer

Yes. With 8 bits a weight and a runner written for this one model, Maia-3 is a 4.9 MB download, starts in about half a second (in Chromium) and takes 0.14 seconds a move on a phone four times slower than the test machine. It plays as it does on the desktop.

## How small the model can get

Every weight rounded to fewer bits, with one scale for each column, and the chances of every legal move compared with the original's in the 3,268 real positions of `human-opponent.md`.

| | Download | Chances that move elsewhere, mean (worst) | Same likeliest move | Given up per move |
| --- | --- | --- | --- | --- |
| Original, 32 bits | 21 MB | | | 0.0888 |
| 16 bits | 9.4 MB | 0.01% (0.1%) | 100% | 0.0888 |
| **8 bits** | **4.9 MB** | **0.5% (2.3%)** | **99.2%** | **0.0888** |
| 7 bits | 4.3 MB | 1.0% (4.8%) | 98.6% | 0.0889 |
| 6 bits | 3.8 MB | 1.9% (8.9%) | 97.4% | 0.0889 |
| 5 bits | 3.3 MB | 4.0% (20.3%) | 95.2% | 0.0905 |

By rating, with the temperature the opponents use. "Given up" is on the Grader's scale from 0 to 2; "same move" is how often it plays the move the person played.

| | 800 | 1000 | 1300 | 1600 | 1900 | 2000 |
| --- | --- | --- | --- | --- | --- | --- |
| Real players give up | 0.123 | 0.124 | 0.076 | 0.070 | 0.064 | 0.071 |
| The desktop's Maia-3 | 0.125 | 0.104 | 0.077 | 0.072 | 0.064 | 0.074 |
| The phone's copy | 0.125 | 0.104 | 0.077 | 0.072 | 0.064 | 0.075 |
| Same move, desktop | 34.1% | 37.8% | 42.2% | 44.9% | 48.8% | 46.8% |
| Same move, phone's copy | 34.0% | 37.7% | 42.2% | 44.9% | 48.8% | 46.9% |
| Same move, Stockfish at Skill Level 0 | | 22.5% | 22.0% | 23.0% | 23.8% | |

## What runs it

In a Worker, in Chromium and in WebKit 26 (Safari's engine), with the whole browser held to a share of one processor core. The median of 39 moves; memory is what the browser's processes grew by.

| | onnxruntime-web, Chromium | onnxruntime-web, WebKit | Our runner, Chromium | Our runner, WebKit |
| --- | --- | --- | --- | --- |
| Download besides the model | 3.7 MB | 3.7 MB | 3 KB | 3 KB |
| Memory | 175 MB | 250 MB | 77 MB | 73 MB |
| Start, full speed | 0.8 s | 1.5 s | 0.4 s | 0.2 s |
| Start, 4 times slower | 8.6 s | 15.5 s | 1.7 s | 1.1 s |
| Start, 8 times slower | | | 4.0 s | 2.5 s |
| A move, full speed | 32 ms | 32 ms | 30 ms | 29 ms |
| A move, 4 times slower | 0.20 s | 0.18 s | 0.14 s | 0.14 s |
| A move, 8 times slower | | | 0.32 s | 0.32 s |

- Four times slower is a common stand-in for a mid-range Android phone. A recent iPhone is closer to full speed.
- Since 24 December 2026 our runner starts faster in Chromium: 0.07 s at full speed and 0.4 s when 4 times slower, measured again beside the old one (0.4 s and 1.7 s). Most of the start had been a function called for each of the 5 million weights while unpacking them; a plain loop gives the same weights. WebKit wasn't timed again.
- Turning off onnxruntime's start-up optimisations saved only 2 to 3 of its seconds.
- With the original weights, our runner's chances differ from onnxruntime's by less than 0.001% (327 positions), and the top three moves match the original Python in all 408 parity positions.

## On the desktop

The same runner replaces onnxruntime-web there. The mean of two runs each; the weak desktop is two cores held to half of one.

| | Before: onnxruntime-web | After: our runner |
| --- | --- | --- |
| One guess, 4 cores | 26 ms (3 threads) | 44 ms |
| One guess, 2 cores | 43 ms | 40 ms |
| One guess, a weak desktop | 116 ms | 95 ms |
| A Review's worth (20 guesses in a row), 4 cores | 0.5 s | 0.9 s |
| The same, 2 cores | 0.8 s | 1.0 s |
| The same, a weak desktop | 1.9 s | 1.9 s |
| Loading the model, 4 cores | 1.0 s | 0.07 s |
| Loading the model, a weak desktop | 3.4 s | 0.26 s |
| Memory | 220 to 440 MB | 43 MB |

The general runtime spread its work over several threads, so it was faster where there are cores to spare: by 0.4 s in a Review, which takes over 30.

## Limits

- No real phone was used. Heat, a full memory and Safari's own limits may differ.
- A second, smaller model wasn't needed, so none was tried: 5M is the smallest Maia-3.

The scripts, and how to run them again, are kept with the project's evidence, not in the repository.
