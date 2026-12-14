# Replaying the 2014 comparisons

This extract preserves the two count forecasts, the comparison across move orders and the follow-up on changed replies. The original [exploratory design](SIMPLE-CHECK.md) and [validation plan](VALIDATION-PLAN.md) also describe neural and engine comparisons outside this extract. The April plan was fixed locally before inspecting the two later files. There was no external registration. New months can contain returning players.

## Check the saved evidence

From this directory, run the following with Python 3.12. The first command needs only the standard library. It checks the plans and manifests against saved hashes, the position list, weighted totals, differences, copy rates and nested counts. It cannot reconstruct the sampling intervals from individual games.

```sh
python3 check.py
python3 -m pip install -r requirements.txt
python3 -m unittest discover -s . -p 'test_*.py'
```

The tests check every saved position and use synthetic games for the filters, compressed streams, split between months, count rule, shared-account intervals and changed replies. They use no live service.

## Check against the source games

The standard rated games come from [Lichess contributors](https://database.lichess.org/) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Place the unmodified January through April 2014 files together in a local directory named `archives`. The [January and February manifest](fresh-digests.txt) and [March and April manifest](validation-digests.txt) give the filenames and SHA-256 digests from the [publisher’s list](https://database.lichess.org/standard/sha256sums.txt). The four compressed files total about 490 MB. Raw games can identify players. Keep them outside any shared package.

```sh
python3 validate.py --local archives
python3 replay_forks.py --local archives
```

Both commands read local files, check their hashes and compare the replay with the included aggregates. The first command checks [February](evidence/simple.json), [retrieval by position](evidence/nearby.json) and [April](evidence/validation.json). Use `--period april` or `--period february` for one pair. The second checks [the changed replies](evidence/forks.json) using the first two archives. Account labels are grouped in memory. The scripts save no game records.

## How the samples were defined

The [reader](archive.py) accepts rated standard Blitz and Classical games with both ratings, a recorded result, the ordinary starting position and at least seven half-moves for the forecast. The [sample builder](fresh.py) matches the full position after six half-moves, including castling rights and move clocks. The fixed list came from positions with at least two move orders observed ten or more times each in January and February 2013 combined. A separately studied opening was excluded. The archive audit totals include that opening before its removal from the 378 boards.

The earlier archive supplies counts. Each account playing White contributes its first observed decision on each board in the next archive, ordered by UTC start time with ties in file order. Test answers never update the forecasts. The [move-order comparison](nearby.py) picks the latest eligible examples before testing whether both moves remain legal. It compares origin and destination squares, so differences in notation do not create a mismatch.

The [follow-up](replay_forks.py) groups the same two source files by UTC start month instead. It keeps the first February visit even if a later one offers a clearer comparison. After a repeated fourth move, it checks Black’s reply against all recorded January replies to that move on that board. It compares White’s fifth move with the latest usable January example. The `1300s` subset uses the current White rating from 1300 through 1399.

## Counting and scoring

The ordinary table adds 0.1 to each legal move count and normalizes. For the personal table, remove this White account’s answers first and smooth the remaining counts to get probability *p*. If the player chose this move *k* times in *n* earlier visits, the new probability is

    (k + u × p) / (n + u)

The fixed value *u* = 1.4071447148778613 corresponds to a single-answer mixture weight of 0.41542994645036957 fitted in January and February 2013 using [Maia-3](https://github.com/CSSLab/maia3). Both the position list and the fitted weight are inputs here. [Validation](validate.py) checks the numerical implementation against the [standalone rule](memory_rule.py) on every first visit. Ties use alphabetical standard algebraic notation.

The saved metrics are negative base-two log probability, top-choice agreement and the sum of squared probability errors over legal moves. Paired differences subtract the ordinary table from the personal table. For a paired mean, [the interval calculation](inference.py) allows shared accounts in either color and subtracts duplicate contributions from pairs sharing both accounts. It holds the fitted forecasts fixed and assumes no further dependence across disjoint accounts. Secondary comparisons have no adjustment for multiple tests.

The analysis scripts are licensed under [AGPL-3.0-or-later](COPYING). [python-chess](https://python-chess.readthedocs.io/), NumPy and Zstandard are separate dependencies. The saved results contain aggregates and opening positions. The package includes no player records, game identifiers, engine or model weights.
