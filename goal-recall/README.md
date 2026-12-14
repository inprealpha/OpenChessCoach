# When does a saved Goal reach Coach?

For 3.Bxf7+ after 1.e4 e5 2.Bc4 Nc6, saving a Goal about testing king captures leaves the ordinary Board brief unchanged. The same Goal appears after quiet 1.e4 when the opening label contains “King’s”. The current selector uses words in the opening or Lesson name.

Black has two legal replies to the bishop check, Kxf7 and Ke7. Only the king can capture the bishop. A Goal about comparing **replies** fits here. A Goal about comparing **captures** needs a second capture.

## Replay

Use Node 24 and an existing OpenChessCoach checkout with dependencies installed by `npm ci`. The reference revision is `cc0fe8e113c7b378de7a68998d1051558a621c22`. [The input check](checkout.mjs) pins the dependency lock and selected source files by content, so a later checkout can also run if those inputs match.

Set `OCC_PATH` to the absolute checkout root. From this directory run

```sh
node --permission --allow-fs-read="$OCC_PATH" --allow-fs-read="$PWD" replay.mjs
```

Success prints a table and `PASS`. Add `--details` for each probe. The replay needs no network, files written to disk or model service. It uses SQLite in memory, the application's single-threaded Stockfish at depth 10 with five lines, and FakeCoach.

## What the checks measure

[The 90 synthetic probes](probes.mjs) use 13 boards. In 25 probes the intended Goal should reach the brief. In 65 it should stay out. “Helpful” means the intended Goal reached the brief. “Unwanted” means any Goal appeared where none was expected. Repeated positions and wording tests informed the rules. These counts describe this test set only.

| [Selector](policies.mjs) | Helpful of 25 | Unwanted of 65 | Net added prompt characters over 90 calls |
| --- | ---: | ---: | ---: |
| Current topic matching | 0 | 4 | 0 |
| Include question keywords | 11 | 52 | 7,015 |
| Block some negative wording | 18 | 11 | 2,792 |
| Require listed replies | 13 | 2 | 1,305 |
| Also check the actual checker | 13 | 0 | 1,093 |

The last three rules reserve this Goal family from opening matches and add a fixed preference when eligible. The blocklist missed requests to keep Goals private. The last two rules accept one Goal and narrow wording. A check symbol and a listed king capture still misled the fourth rule twice on a discovered check. The fifth uses existing legal counts and requires both comparison moves in the Engine replies.

[The replay](replay.mjs) checks [the recorded results](results.json), the 3,500-character brief limit, and unchanged chess facts, practice options, fake replies and Engine question counts. The checked rule adds 106 characters for the bishop example and at most 109 per call. It drops the cue if space runs out.

Review eligibility is supplied as a fixture. The replay skips game loading and network handlers. The checked rule missed 12 useful cases, including natural paraphrases and multiple Goals. A separate synthetic Coach note still appeared through the original topic selector in four cases under every rule. FakeCoach cannot establish whether a real answer or learning improves.
