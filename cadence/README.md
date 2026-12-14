# Does a player who practises every evening get a later test?

The first scheduler gave a diligent imaginary player fewer opportunities when they practised more. Trying two boards each evening used both topics again before either reached the two-day interval. A month went by with **zero** delayed checks.

## Replay a month

The player misses the first question on every board, accepts help and solves the second capture. A later check must follow its qualifying hint by at least 48 hours, with no intervening board of that kind. The same board can never count again. The two kinds of decision concern an attacking line and a defence. On each visit the program asks for a fixed number of boards two minutes apart. It stops at 30 days or 72 boards, whichever comes first. A constant draw of 0.37 selects an entry from each eligible pool. The first answer arrives at 12 seconds and the hint at 38 seconds.

Each cell gives the number of qualifying checks and the longest consecutive sequence from one topic. The denominator at the top is the number of boards seen. A longer sequence makes the task more predictable. It may also get tedious. We have no player ratings for that tradeoff.

| Scheduling choice | 1 per day, 30 boards | 2 per day, 60 | 3 per day, 72 | 4 per day, 72 | 6 per day, 72 |
|---|---:|---:|---:|---:|---:|
| Previous deferral rule | 7 / 2 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |
| Keep the two pools within three boards during deferral | 7 / 2 | 10 / 4 | 7 / 6 | 0 / 6 | 0 / 6 |
| Allow five | 7 / 2 | 10 / 4 | 7 / 6 | 5 / 8 | 0 / 10 |
| Allow eight | 7 / 2 | 10 / 4 | 6 / 6 | 6 / 8 | 2 / 12 |

A one-day threshold and the previous deferral rule produced 14 offers for one board a day. **None** qualified at 48 hours. All five rules produced zero qualifying checks if the player exhausted the bank in a single sitting. Exhaustion, a long break and not returning at all differ from a failed answer.

Scoresheet keeps the 48-hour interval and uses the three-board allowance. During a burst the ordinary choice alternates tasks. It can briefly continue one kind when the earlier hint for the other task is at least half a day old. A sufficiently old check takes priority. The 21-day limit, removal of the source, outcome of the first try and prior exposure still matter. The allowance governs one choice, so the six consecutive boards seen here are an observation in this simulation. There is no general six-board limit.

## Hold the boards still and change the answer

At one board each day, replay the identical sequence of 30 boards twice. Change only the response on the seven delayed checks. When those checks succeeded, the next ordinary misses received zero offers to change sides. When those checks failed, there were twelve. This verifies that the suggestion can depend on what the player did on a different board. Neither run estimates a teaching effect.

## Check the numbers

Use Node 24 and a dependency-installed checkout of [the application](https://github.com/inprealpha/OpenChessCoach/tree/66f4559e5bde1030f998dd7e867027fa5d1caaa2). In this directory run

```sh
node replay.mjs /path/to/OpenChessCoach --check
```

The [program](replay.mjs) verifies the source hashes, imports the actual selection and hint functions and runs four variations in memory. The previous scheduling rule is the deferral condition from [5fe673e](https://github.com/inprealpha/OpenChessCoach/tree/5fe673e76d3e68dfa6144d85c77af4b023323c24). All arms use the newer hint and record logic so the first comparison isolates the scheduling condition. Read the full [counts](counts.json) or omit `--check` to regenerate them. One simulated month per cell is a diagnostic, with no sampling interval or claim about typical usage.
