# Methods and limitations

> **Release note.** The released files use local row and group labels. Source indices, original move hashes, historical names and calendar years have been removed from the observations. The comparison uses the recorded training and test split. Rechecking dates or game identity requires the original collections. These are public historical records, and the six groups may still be distinguishable from their sample sizes. The historical scripts can recover the original metadata in a separate private copy.


## Data and answer keys

[PGN Mentor](https://www.pgnmentor.com/files.html) supplied the public game scores for [Anderssen](https://www.pgnmentor.com/players/Anderssen.zip), [Blackburne](https://www.pgnmentor.com/players/Blackburne.zip), [Chigorin](https://www.pgnmentor.com/players/Chigorin.zip), [Morphy](https://www.pgnmentor.com/players/Morphy.zip), [Steinitz](https://www.pgnmentor.com/players/Steinitz.zip) and [Zukertort](https://www.pgnmentor.com/players/Zukertort.zip). [mine.py](mine.py) fixes the six ZIP hashes and removes repeated complete move sequences. In the original local run, archive name, game index and ply located each witness. The player named in an archive may have been on either side of the example.

[positions.py](positions.py) uses [python-chess 1.11.2](https://pypi.org/project/chess/1.11.2/) to replay positions. Every stored candidate was played. A proposed reply is a plausible geometric capture by a specific non-king piece. The real opponent need not have played it. The program checks the full legal move list after the candidate. It excludes en passant, castling, promotions, king candidates and terminal positions from the scored sample. A terminal position is allowed in the opening demonstration.

| Case | Defender pinned before | Pinned after | Capture legal |
| --- | --- | --- | --- |
| Stable pin | Yes | Yes | No |
| Free defender | No | No | Yes |
| A move uncovers a pin | No | Yes | No |
| A move releases a pin | Yes | No | Yes |
| The defender captures the new pinning piece | No | Yes | Yes |
| A separate checking piece remains | No | No | No |

The bank contains 40 per case, one per game. Twenty-four form the question pool and 16 the forecast test set. There are no repeated placements within the starting or resulting diagrams. The balanced distribution deliberately oversamples rare patterns. It cannot estimate their prevalence. Different games can still share opening patterns.

## Actual move forecasts

The separate evaluation removes the 240 probe games. For each remaining game, a move-sequence hash sets a starting threshold from ply 12 to 41. The miner takes the first qualifying capture by the opponent at or after that threshold. The named player must have both a legal immediate recapture to that square and at least one alternative. En passant by the opponent is excluded. A position is used once. The target is the actual response. The hash uses the whole score to vary the threshold. This is retrospective sampling. The prediction model receives only the preceding board history.

The comparison uses [Maia-3](https://github.com/CSSLab/maia3) policy logits on eight consecutive frames, legal softmax, and the sum over recaptures. Both rating inputs are fixed at 1800. These inputs describe a baseline policy, with no claim about historical ratings. A separate adapter agreed within 0.000000005 probability on 24 sampled positions after rounding. Model training overlap with these historical positions is unknown.

Each player's test set begins in the year containing their 65th percentile game. Year ties stay together, leaving uneven split sizes. Population calibration fits an intercept and a slope on the other five players' training subsets. Some of those games occurred after the target player's career. This tests transfer across players with a within-player temporal split. It does not recreate live historical forecasting. [historical.py](historical.py) also fits a regularized personal log-odds shift or a local shift from 16 own examples close in material role, check, options, phase and Maia logit. All variants use the same 971 targets.

Brier is mean squared probability error. Log loss uses natural logarithms with boundaries at 0.000001 and 0.999999. Reported paired bootstrap intervals resample games 2,000 times. Moves from the same player can be correlated. Six player identities give little precision about a broader population. Public games, conditional rule-following bots and real coaching outcomes are three different evidence sources. The third remains unmeasured.

## Active diagnosis

[coach.py](coach.py) maintains weights for nine answer rules. A legal reader begins at 0.38. A reader using the previous pin flag begins at 0.10, and one checking the previous pin line at 0.07. Rejecting any currently pinned capture begins at 0.10. Ignoring pins and ignoring independent checks each begin at 0.08. Constant yes, constant no and a coin flip receive 0.05, 0.04 and 0.10. Each deterministic rule expects a 12% slip. These are design choices.

Each unaided response multiplies each weight by the probability it assigned to that response. Weights normalize and drift halfway toward the prior over 14 days. One recent structured claim can multiply one weight by at most 1.5 for question selection. Direct eligibility for reporting recomputes without claims. The next question maximizes the binary entropy of the mixture's forecast minus the weighted entropy of its components. When the previous-board explanations lead, the selector also asks unchanged positive and negative controls.

[simulate.py](simulate.py) independently executes each bot's board logic and flips answers at a per-run rate drawn from 6% to 20%. All strategies see the same simulated responses for a given run and position. The core six bots intentionally correspond to six candidate rules. The test primarily checks whether the implementation recovers behaviors it can represent. The nearest-example comparison uses four neighbors with distance based on pin state, legal answer, piece roles, line membership, capture, check and color. It is a transparent feature-retrieval baseline. It makes no claim about all semantic search systems.

At eight questions, the paired Brier difference for active versus random selection was −0.02616. The descriptive interval from 1,000 paired resamples of simulated runs was −0.03126 to −0.02062. The same 96 test positions recur across runs. These intervals describe simulation variability only.

### A failure and a revision

After observing poor generalization when rules depended on board context, two exploratory checks used fresh simulation seeds and the same public bank.

* The verification stage requires at least six exploratory probes, combined previous-board weight of 0.70 without claims, both kinds of changed-pin evidence, and a correctly answered positive and negative control. Eight new questions cross pin creation and release, White and Black, and pawn and other defenders. The two old-board rules agree on all eight. A finding requires seven matching errors. The direct comparator instead requires weight of 0.80, repeated errors of both signs and both controls. The two procedures differ in thresholds as well as selection.
* [scope.py](scope.py) models an unchanged prediction, a global rule, and separate rules by color, defender type, capture or check. The weights start at 0.15, 0.55 and 0.075 per partition and update by predictive likelihood. At 12 questions the scoped model scored 0.17088 versus global 0.21016 and prior 0.18556 for the two known switches. On unmodeled switches by file group or game phase the scores were 0.18409, 0.19313 and 0.18434. On the six original scripts the scoped model slightly worsened Brier from 0.11706 to 0.11944. This extension is evaluated separately from the interactive release rule.

## Claims, forgetting and intervention

| Synthetic check | Result |
| --- | --- |
| A misleading claim after four answers | Ignoring it gave Brier 0.16936, a 1.5× cap gave 0.17051 and 100× weight gave 0.22517. |
| Twenty old answers, 42-day gap, four fresh answers after a change | Permanent evidence gave 0.26360, decay 0.13494 and a reset 0.13086. |
| Same gap with no change | Permanent evidence gave 0.11497, decay 0.15333 and a reset 0.17107. |

The display experiment compares two bots that give identical answers before any display intervention. One recomputes from the visible resulting board. The other persists with its earlier answer. Pairing uses eight pairs of distinct positions matched by changed-pin class. One position in each pair is randomly assigned the extra display. A positive recommendation requires a one-sided exact sign-test tail of at most 0.05 and a positive difference in both four-pair blocks. With 512 simulated runs per bot, the programmed responder gained 73.39 percentage points on average and triggered a recommendation in 81.45% of runs. The persistent bot averaged −1.07 points and triggered none. Effects were deliberately built into the bots. Real responses could include carryover, fatigue, prompting and order effects.

In a separate 256-run delayed test, two scripts had identical error-free initial and assisted histories. Seven days later one script switched to legal reading and one persisted. At 12% response noise, the former retained the old finding in 0% of runs and the latter in 98.44%. A human trial would need fresh unaided decisions collected before feedback, randomized encouragement, delayed retention and transfer to unprompted play. The current test establishes that the agent can change its mind.

## Deployment and reproduction

The selector uses prechecked chess facts, small probability vectors and the local event list. On one shared host, 1,200 warm calls took a median 0.082 ms and a 95th percentile 0.114 ms of CPU time. Twelve answers serialized to 788 bytes with study day zero. This excludes startup, rendering, disk, models and chess engine work. Run `python reproduce.py --cost` to measure locally. A production LLM can propose a rival or phrase a question. Keep move legality, predicted answers, evidence admission, deletion and scoring in auditable code. A retrieved story is a source of hypotheses. It earns weight through predictions made before observing new answers.

The supplied [forecasts.json](forecasts.json) is sufficient for the public comparison. The following optional commands rebuild inputs from the source files, query a compatible existing ONNX model, and check both opening lines with a UCI engine. Run in a disposable copy since the commands write generated data locally. Network access is needed for the archives and optional packages. The model itself is not bundled.

```sh
python mine.py --download
python vectors.py
npm install --no-save onnxruntime-web@1.30.0 stockfish@18.0.8
node policy.mjs /path/to/maia.onnx
python twin_check.py node node_modules/stockfish/bin/stockfish-18-lite-single.js
```

The exact Maia-3 5M export used SHA-256 `10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9`. [policy.mjs](policy.mjs) verifies it. A different conversion or runtime can change forecasts. The supplied scores and cached probabilities let readers rerun every reported statistical comparison without that export. Stockfish 18 Lite WASM used a 30,000-node limit per search. In the bishop variation it preferred 6.Ng3 at +0.45 and evaluated forced 6.Nd6+ exd6 at −3.86 for White. These engine values depend on the search. The legal status of the recapture follows directly from the board.

