# Director's cut · reproduction notes

Read [the research appendix](appendix.md) first. Python 3.12 with the `chess` package is sufficient. This run used `chess==2.0.0`. No model, engine binary, network service or private game is required. Run in this directory.

```bash
python frame_tools.py
python year.py
python year.py --trace --years 0
python year.py --world "missed responder" --seed 2027 --years 0
python year.py --world "missed responder" --seed 2027 --years 0 --screen-first
python year.py --world "false alarms" --years 0
python mine.py --audit-original
```

- [frame_tools.py](frame_tools.py) replays each branch from the standard start, requires equal final FEN and no available draw claim at that point, checks a unique changed ray, grades the two offered moves over all immediate replies and checks the matching constraints. It rejects bad programs, illegal paths and unequal endpoints. The parser bounds program size, vocabulary, number of variables, predicates and stages. A correct replay, a wrong answer and an alternate interaction run as checks.
- [deck.json](deck.json) contains 200 distinct synthetic final boards, each with two legal routes. Rows contain a UCI prefix, two three-ply suffixes, a quiet move and a pawn capture. Every move is replayed by the verifier. The first suffix is the blocker route. The player-facing order must be shuffled. 60 danger and 60 foil positions use diagonals. Another 40 of each use ranks or files. Exposure is limited to one prior history per diagnostic board. The game itself deliberately shows two choices.
- [mine.py](mine.py) optionally regenerates the bank, replacing `deck.json`. With `--audit-original` it reconstructs the first bank and reports the shortcut score without overwriting the revised bank. The revised seeded search examined 3,861 random playouts in about 21 CPU seconds on this machine. Legal-move ordering can change with library version. Random play shows mechanical feasibility only. No rating-conditioned plausibility filter was used. The optional search is specialized to this proposal. A real tutor would prefer natural positions, stronger analysis, and rejection of unstable or misleading examples.
- [year.py](year.py) runs the legal transcript plus a separate probability simulation. The transcript maps synthetic decisions to actual legal options. The simulation draws binary outcomes without replaying the chess corpus for each year. It assumes no effect of individual board difficulty, repeated testing or fatigue. These are important limitations.

## Calendar and decisions

Week 1 supplies the clue. In the direct policy 40 lesson slots span weeks 2–51, with ten gaps. Each slot uses one previously unseen diagonal board. A randomly permuted list assigns 20 games and 20 cues independently of the material. Seven days later, before a new lesson, two previously unseen file or rank boards are attempted, one of each label in random order. Practice is scripted perfect in both arms. The delayed pair alone earns credit. In a live trial, conceal the pattern among ordinary moves, allow several decoys, and watch for someone inferring the second label from the first.

The rejected screen-first policy uses 80 additional decisions over weeks 2–11. For each label, 20 randomly assigned clips have a newly opened line and 20 have an already open line. Continue only if the latter earn at least four extra correct danger answers, the one-sided exact randomization tail is at most .10, and the absolute foil difference is at most five. The same 40 lesson comparisons then occupy weeks 12–51. Both simulated designs share potential draws. Unused screen decisions are hidden, discarded and never counted in the direct session.

The default favors the cue. Try the game again only if all of these illustrative criteria hold at the fixed endpoint.

- At least three more recorded pair successes out of 20 and a one-sided exact randomization tail at most .05.
- At most two fewer safe captures, at most three fewer returned pairs and at least 15 returns in each arm.
- Still ahead if all missing cue pairs were successes. Missing game pairs already earn zero.
- Both arms observed in the last 20 assignments and the game's recorded success rate then at least the cue's.

For a fixed 20/20 allocation the exact tail is the hypergeometric probability of at least that many game successes given total successes. Its sharp null is no assignment effect on any recorded outcome. The comparison may mix direct effects with carryover. It does not identify how much of a skill was learned. A missed check is unknown skill, while the policy objective is recorded success per assignment. No repeated looks or multiple proposal searches are accounted for. Reusing the same holdout for repeated proposals would invalidate the interpretation.

## Data-generating assumptions

All probabilities below are invented inputs. Conditional on the world, danger and foil decisions are independent Bernoulli draws. One return indicator covers both decisions. The base diagnostic probabilities of success on danger are .30 newly opened and .80 already open, with .86 for either foil. Base follow-up probabilities for the cue and the game are .45 and .90 for danger, .86 and .90 for safe captures, and .95 for return in both arms. The 5,000 years in each scenario use seeds 43000 through 47999.

| Scenario | Changes from the base |
|---|---|
| large | None |
| modest | Danger .56 vs .68, safe .86 for both |
| no added effect | Danger .57 and safe .86 for both |
| false alarms | Game safe .42 |
| many misses | Game return .60 |
| late reversal | Game danger .30 after 20 assignments |
| durable after once | Both arms' danger .90 after the first game |
| missed responder | Diagnostic danger .55 for either history |
| full null | Combine no added effect and missed responder |

The optional Brier scores compare pooled and history-specific Beta(1,1) predictive means on a balanced new pair using known simulation probabilities. Lower is better. With an induced history effect, splitting improves expected loss from .2516 to .1931. With equal histories it worsens from .2530 to .2577. The split is a cheap statistical baseline. No LLM performance is inferred.

## Privacy and scope

The local summary is measured as compact UTF-8 JSON. Each arm stores counts of assignments, returns, danger successes, safe successes, paired successes, late assignments and late paired successes. A screen, when used, adds four counts. The year runner installs a Python audit hook rejecting socket and process-launch events and writes no player file. This smoke test provides neither sandboxing nor guarantees about production telemetry. Console traces are synthetic. Do not log real moves by analogy. In a product, keep pending-arm state and deck cursor locally, erase expired state and let the player remove the entire recipe and its evidence.

The 200 positions, deterministic checks and simulation validate feasibility and expose decision errors under assumptions. They do not establish how often an agent could invent good recipes, whether people would enjoy this game or whether the learning would transfer to real games.
