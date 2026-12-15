# Can an existing player upgrade?

[Compare releases](../CHOICES.md) · [Try Scoresheet without installing it](../TRY.md) · [Tested pull request](https://github.com/inprealpha/OpenChessCoach/pull/168)

**Both browsers kept the old games and pairing across the upgrade.** A question saved after the upgrade carried across to a second, older Review and survived a desktop restart. With the desktop stopped, each browser reloaded the app, opened a different position on a simulated later date, recorded a request for help and forgot the record on request.

## What we compared

| Step | Check | Result |
|---|---|---|
| Start [992c048](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946) | Review the sample game and a [second game](second.pgn) with the fake Coach. Pair both browsers, open Review and activate the old service worker. | Two games, two Reviews, 56 graded moves, seven Coach calls, one profile and four device rows including the test connections. |
| Stop the old build. Start [25fbefa](https://github.com/inprealpha/OpenChessCoach/tree/25fbefac5865d44adf2f34b0ed95613eb7a1236c) | Reuse the port, data folder, tabs and browser storage. | SQLite schema 14 → 15. The two new practice tables appeared. Both browsers updated their app cache and kept the same identity. |
| Follow the old address | Reload the original tab, then choose **Back to Review**. Also go through **Games → Open Review**. | A plain bookmark opens Review notes. One action returns to Scoresheet. Games opens Scoresheet directly at the key decision. |
| Play from 11.Bxf7+ | Try **11.axb4** from the position before the check. Retry, turn off automatic replies, play both sides. | Both routes reached the same board after **11…exf3**. |
| Save an idea | Show **11…Rxf7**, keep the question about leaving the king where it is, and open the second saved Review. | The prompt hid Black’s reply. **No such move** was correct for keeping the king on its square after **3.Bxf7+**. A desktop restart preserved the offer. No visit counted as a fresh test. |
| Stop the new desktop | Advance only the browser clock by three days, reload Learn from the service worker, ask for help on a fresh board, then forget the record and reload. | The board fit the viewport. The one stored answer was **help**. Forgetting removed the question and answers, leaving the pairing usable. |
| Start the desktop again | Compare the original records by SHA-256, run SQLite integrity and foreign key checks. | Everything matched. For devices, the comparison uses the ID, token hash and revocation time. Last-seen timestamps naturally change. |

The test used Chromium at 1280 × 800 and touch WebKit at 393 × 659 at 3× on Linux. Each browser has its own practice record. The old desktop ran in verify mode. The new desktop ran the packaged CLI with the same provider stand-in as the repository package smoke test, the pinned local Maia file and the repository dependencies. No real provider login, personal games or permanent installation are needed. This does not establish behavior on a physical phone, a rollback to an earlier binary or a change of browser origin.

## A warning during reload

We first reloaded each tab as soon as the desktop started. Two parallel replays got through the game, practice and database checks but failed the check for browser errors. On a further run, WebKit reported a fetch error for the session request as the page was reloading. We separated the two actions and checked the timing independently.

[The control](reload-control.mjs) uses a blank page, a loopback HTTP server and a fetch with a catch handler. There is no OpenChessCoach client or service worker in this control. Under Playwright WebKit, 16 reloads during repeated requests produced 16 matching browser diagnostics. After waiting for the response, 16 reloads produced none. The document saw zero uncaught errors or unhandled rejections in either case. Timing under this repeated load does not estimate how often users see the warning.

The upgrade test now checks a stronger condition before reloading. Both open tabs must establish a session on the restarted desktop without a manual reload. It still fails on browser errors. It checks the same automatic reconnect after forgetting the record offline, then verifies that reconnecting did not restore that record.

## Replay

Use Python 3.12, Node 24, Git and a clean OpenChessCoach clone with both commits available. In that clone check out the PR commit, run `npm ci` and install Playwright’s Chromium and WebKit browsers with their Linux dependencies. Use the app’s [Maia-3 5M file](https://github.com/inprealpha/OpenChessCoach/releases/download/maia3-5m-v1/maia3-5m.onnx). The runner checks the model hash, uses a disposable directory and binds to loopback only.

From this study directory, set `repo` to the clone and `model` to the ONNX file. The default replay builds both commits locally. It works after the CI artifact expires.

```sh
python3 replay.py "$repo" "$model"
```

For the exact PR package, while the [Release artifact](https://github.com/inprealpha/OpenChessCoach/actions/runs/49450056908) remains available, use the GitHub CLI and the second form.

```sh
gh run download 49450056908 -R inprealpha/OpenChessCoach -n npm-package -D release
python3 replay.py "$repo" "$model" --package release/openchesscoach-0.5.2.tgz
```

To run the separate browser control, set `study` to this directory and run `(cd "$repo" && node --input-type=module < "$study/reload-control.mjs")`. Its counts depend on timing and browser version.

The runner verifies the SHA-256 of the tarball, `ba1d6394e55ed96213d43e300c45e4447262c4a3b9385d031f3a08e4d4c932b6`. The GitHub archive containing it had digest `c1297facd4eb5c5471c10d8dc949f579617f664c44306bc8501dab7caa38c2d3`. Both the pinned package and the local rebuild passed. No package was published.
