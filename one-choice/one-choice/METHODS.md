# What the prototype establishes

All requests and moves here are constructed. There were no learners, no timing measurements and no live model calls. The board selector assumes validated cards from upstream. It cannot certify their truth or distinguish a live game from a completed one.

## The cost of changing the opening

The shared baseline respects explicit requests, signed checks, previous exposures, exclusions, time and the player’s preferred format. Today’s explicit mode wins. A standing preference is treated as binding unless changed. The baseline prefers the latest eligible personal game, then tier, a move over a demonstration, shorter duration and an opaque ID to settle a tie.

`coach.decide` adds two rules. Last-session success with help can displace a shorter turn of the same tier from the same game on days 1–7. Two recent unassisted misses on distinct boards of the same topic can replace a turn with a demonstration. These are design hypotheses. The first version and its input contract are pinned in `frozen.sha256`.

`audit.opportunities` crosses four histories, six competing second boards and three budgets. The default always has a 32-second turn. A demonstration takes 12 seconds. These 72 constructed choices isolate costs, with no assumption that the combinations are equally common.

| Selector | Board changes | Turns converted to explanations | Extra reserved seconds, summed | Seconds released, summed |
|---|---:|---:|---:|---:|
| Recent game | 0 | 0 | 0 | 0 |
| First adaptive rule | 12 | 30 | 92 | 600 |
| Reject longer choices | 6 | 30 | 0 | 600 |
| Preserve time and turn | 6 | 0 | 0 | 0 |

The last two rules were designed after seeing the initial choices. Releasing 600 seconds costs 30 attempts. Whether anyone benefits is unknown. A separate grid crosses 151,200 inputs with conflicting constraints, including unavailable boards, stops and insufficient time. All four selectors complied with the coded checks. The strict revision and the baseline made identical choices there. This grid contains no same-game equal-time, equal-tier alternative. Counts describe these grids only.

## Independent challenge

A separate model reviewer authored [reference choices](../one-judge/cases.json) and an [ordering](../one-judge/METHOD.md) from the schema. The blinded comparison used the two functions in the unchanged `coach.py`. Both passed all hard checks. The adaptive rule matched 29/35 learner-context choices and the baseline 28/35. Both matched 4/5 first encounters. There were 42 shared hits, seven shared misses and a single disagreement. Some misses are correlated variants of one situation. The choices are editorial judgments. [Full results](../one-judge/FINDINGS.md) include challenges to giving recency priority over significance or unfinished practice.

The supplemental comparator used the exact snapshot in `lesson_scored.py`. The released `lesson.py` preserves the selector and adds direct side requests and the assisted practice prompt. Both reproduce the same 50 supplemental answers. Only the selector was scored. The optional paired interaction was outside the review.

## A diagnostic that fails even with perfect chess grading

For this check only, A succeeds if the defense prevents all immediate mates. C succeeds if the reply to a designated bad move is mate. Enumerate every legal A move and every legal C move independently. The two decisions are on separate boards. An A answer does not change the board used for C.

| Board and bad move | A successes | C successes | A alone | C alone |
|---|---:|---:|---:|---:|
| Opening, …Nf6 | 8/28 | 1/43 | 336/1,204 | 20/1,204 |
| Rook ending, …Ra2 | 13/20 | 1/20 | 247/400 | 7/400 |
| Constructed board, …Rd2 | 2/14 | 1/26 | 50/364 | 12/364 |
| Same board, …Ka8 | 2/14 | 6/26 | 40/364 | 72/364 |

The final board is `1k6/6QR/8/4p3/8/p7/4r3/6K1 b - - 0 1`. It was deliberately sought as a counterexample. These are exact counts under uniform choices, not a model of human difficulty. The opening’s eight defenses include **…Qg5**, which loses the queen to **Qxg5** without recapture. Preventing mate alone cannot certify a good chess move.

The executable lesson therefore grades only specific listed consequences. Unlisted legal moves get a pending check. The table uses exhaustive local criteria and must not be read as the lesson’s rate of offers. A recorded reply, an explanation, a prior prompt and a second turn can all give clues. Even the first turn on a personal board can reflect memory.

A recognition control offers **…g6** or **…Bc5**, then **Qxf7** or **Bxf7**, hiding check symbols. Neither pair contains the move recorded for that turn. Exactly one of four combinations succeeds on A only and one on C only. This controls simple guessing. Recognizing a supplied answer and generating it freely are different tasks. Moving the bishop from c4 to d3 makes **Qxf7+ Kxf7** possible. Giving the king h7 in the rook example permits **Re8+ Kh7**. Such close variants expose shortcuts and cannot serve as independent later tests.

## Minimal memory and next test

For a given candidate set, `lesson.window` retains the final interaction, at most two recent events per relevant topic and one previous exposure per relevant board. These are all history queries the selectors use. The bound is one plus twice the number of candidate topics plus the number of candidate boards. The underlying exposure index remains on the desktop. This is a compact query, not a deletion guarantee. One accepted side request is consumed on use and expires after seven days. The seven days are adjustable.

Compare the simple and revised openings only where they disagree, with consent and either choice welcome. Assign the offer once, keep the same correction for the two sides of a card, and reserve the later test before assignment. On genuinely new boards include a danger and a safe case. Count both finding the punishment and keeping a sound move. Record elapsed time, changes of mind, help, missing returns and delayed unaided answers separately. A missed return says nothing decisive about ability.

Run `python3 imbalance.py` with chess 1.11.2 to reproduce the legal counts and controls. `search_example.py` contains the optional deterministic search for the constructed witness. `python3 examples.py` uses hand-authored packets, not general chess analysis.
