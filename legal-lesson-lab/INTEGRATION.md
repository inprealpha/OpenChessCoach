# Where the agent belongs

A player asks, “That queen is right next to my king. Why can’t I just take it?” Show the board at the check. Let the player try the king capture and point to the one guarding piece. If they instead ask “What could I play earlier?”, return to the original decision. These are different tasks on the same evidence.

There is no measured advantage here for paying an agent to choose a move, grade a board or remember an explanation. The experiment suggests two narrower interfaces.

## 1. Propose a new test

Use this path for a gap in the teaching library. It can run away from the player's clock, using public or explicitly shared examples.

1. Create a small packet of legally established relations, including successful decisions and failures. The [reconstructed example](examples/discovery.json) contains six short cases from different public games. The designing agent also saw the development pilot. The packet illustrates the cost of a request. The design drew on more than those six cards.
2. Request up to six proposed tests in a fixed language. A draft contains a conjunction, a forecast direction, a comparison search order and an exercise preference. It has no authority to grade a move or change a learner record.
3. Parse the proposal locally. [The parser](ideas.py) rejects unknown or repeated fields, unsupported predicates, oversized strings and duplicate conditions. A model cannot supply executable code or run a chess command.
4. Compare each condition with an existing human move forecast on later decisions. Keep both the denominator and the counterexamples. A screen can reject an idea. A favorable result only earns a check on fresh data.
5. Have the local rules and engine construct real branches. Preserve the actor, target and immediate check. Check both positions independently. Save the verified board sequence and the limits of the analysis.

One of the recorded drafts takes this form.

```json
{
  "if": ["same_piece", "standing_capture"],
  "forecast": "attract",
  "compare": ["same_actor", "near_landing", "keep_trade"],
  "ask": "reply_first"
}
```

The hypothesis says that a capture against a target already attacked by the same piece might be unusually tempting. The comparison order asks for another legal opponent move, preferring the same opposing piece, a nearby square and the same capture status. The exercise preference prioritizes the same checking reply where possible.

The forecast failed to establish attraction. The question still works after an actual capture. A test can be a good way to organize teaching material even when it is a bad way to predict a person.

The [historical screen](results/triage.json) would have advanced only the attacked-queen condition for another look. After rebuilding the archive, use a different JSON file to test your own hypotheses. Keep the supplied proposal file unchanged because it identifies the frozen research matrix.

```bash
python3 challenge.py my-tests.json run/local/jan.npz run/results/coefficients.json
```

This reports aggregate evidence only. It is an exploratory tool. Trying additional hypotheses against the same period consumes the independence of that period.

## 2. Choose the question the player actually asked

The six verified examples support five kinds of follow-up each. The routing vocabulary is visible in [coach.py](coach.py). When a user taps a specific option, the local program can act immediately. When a free-form question could imply different activities, an optional agent can choose among the legal activities.

| Volunteered question | Task | Local obligation |
|---|---|---|
| “Why can’t I just take it?” | `take` | The checking piece can be taken by the king on exactly one board. |
| “I thought I had one square next to the corner.” | `flight` | The proposed quiet king move is legal on the comparison board. |
| “What does the bishop have to do with this?” | `guard` | A single identified attacker covers the apparent escape. |
| “I stopped at winning the knight.” | `reply` | Show the capture and ask for an immediate legal mating move. |
| “What could I play earlier?” | `repair` | Return to the decision, grade any legal try for immediate mate and show one screened defense. |
| “Let me try without a clue.” | `decide` | Show both boards without revealing the relationship. |

The prototype uses recorded routes for [eight invented questions](examples/questions.json). It has no model client. The narrow request can be inspected without sending it anywhere.

```bash
python3 coach.py packet 01
python3 coach.py play 01 --plan '{"study":"6f4c8aaf93f07891","task":"take"}'
```

The first command prints a local packet with the volunteered text, allowed task descriptions and a short identifier for this exact public example. The second replays a recorded response. A stale ID, invented move or unsupported activity falls back to the unhinted decision. A study ID checks consistency. Authentication requires a separate mechanism.

A future provider should receive only the opt-in question and the offered activities. A quote can itself contain identifying information. Do not treat escaping JSON as anonymization. No private history, engine transcript, game identifier or name is necessary to choose between these activities. If a question names a different position or the requested action is unsupported, offer the ordinary board and let the player choose a task directly.

## Local evidence and scheduling

The [postgame adapter](review.py) reads finished standard games, examines the first eligible decision on the selected side, and tracks a single observable cue. One-off review is available after a verified incident. The automatic demonstration is deliberately more conservative.

* Maintain up to twelve observations over the last 28 days. Record a distinct game key, a board key normalized across colors, a date and one outcome. The local keys are salted and discarded with the session.
* Separate matching captures that allowed mate, other moves that allowed mate, and successful defenses. Do not infer what the player saw. Repetition, hint use and synthetic practice are separate activities.
* An offer requires at least four opportunities on three days, two matching misses and a successful defense. Three consecutive defenses put the cue to rest. Offer at most once per 28-day window. The prototype thresholds still need validation with learners.
* In the PGN demo, a recurring prompt also requires a current matching event. Check the source position with Stockfish, find the same king action and piece types in a different study, and withhold the prompt if either check fails. The command reconstructs the history in memory each time. It does not implement cross-process notification tracking.
* The [replay study](results/memory.json) measures historical eligibility before this final current-event and engine screen. Its `offer` state means that support is present. It is not a count of prompts displayed.

After a successful transfer exercise, keep the actual game counter unchanged. The new evidence is a practice result. The first independent, unhinted decision in another completed game is a different kind of evidence.
