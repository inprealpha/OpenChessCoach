# A coach that follows the Player across games

A useful practice plan answers three questions. What should I look for next time? Which decision led to that advice? How will I know when to move on?

## The first loop

An imported game contains eight decisions after an opponent's capture. The Engine grades two as Mistakes. Player Profile offers a Blunder check Lesson and opens the Review at Bxf7+. In Learn, **Try this position** asks the Player to choose between two moves from the saved Review. They can play either on the board or select it by name. The grades, the move from the game and the Engine’s reply stay hidden until the choice. Trying a third move gives a prompt to choose one of the two, never an invented grade. The Player can see the original position. In a later game, the Coach gets a short reminder at the first matching key moment. After two later reviewed games with a relevant decision and no Mistake or Blunder in that context, another topic can take priority.

“After a capture” describes when the decision happened. The Player may have seen the threat and miscalculated, or missed it entirely. The Coach should ask about their reasoning before drawing conclusions. A player who makes a different Good move still succeeds.

| Stage | Responsibility today | What can change independently |
| --- | --- | --- |
| Observe | [Desktop query](../../packages/backend/src/practice.ts) reads saved grades for the Player's side. | New detectors can use saved Engine facts or optional local Maia comparisons. |
| Interpret | [Practice evidence](../../packages/shared/src/practice.ts) counts opportunities, misses and distinct games by context. | Replay the same evidence with a different grouping or model. |
| Choose | `choosePractice` picks one topic with a lesson and example. | Compare different schedules, or let the Player pick a goal. |
| Explain | [Review](../../packages/backend/src/reviews.ts) gives one existing Coach call a reminder alongside the board facts. | Test concise explanations against guided questions on the same examples. |
| Check again | Recompute after the next counted Review. | Measure recall and success on previously unseen positions separately. |

**Scope of the evidence.** Use up to eight counted Reviews in game order, newest first. The order follows the game list, using the recorded date, import time when undated, and game ID for ties. The exact sequence of undated or same-day games can be uncertain. A Review reminder draws only on games earlier in this order. Backfilling a dated older game cannot provide evidence of improvement after a more recent error. Exclude decisions with fewer than two saved candidates. Classify by the opponent's check, then a capture, then the first ten moves from the standard start. Count only Mistakes and Blunders as misses. No qualifying miss means no recommendation. Prefer more games with misses, then a more recent miss among relevant Reviews, then a higher fraction of misses. Two subsequent relevant games with no miss retire a topic until another miss. Two games can contain the same position. Replaying the exercise itself never counts. These are adjustable teaching rules, with no claim of statistical significance or mastery.

Deletion and side changes remove the underlying evidence. Reopening a Review never records an extra attempt. The read-only `profile.practice` endpoint returns just the chosen summary and a move reference. It creates no permanent diagnosis or training dataset.

## How much work should a decision cost?

| Player action | Work allowed in this version |
| --- | --- |
| Open Learn or Player Profile | One small paired request alongside the usual page load. No model, search or remote service. An unavailable plan leaves the rest of the profile usable. |
| Try the position | Read one saved game and Review. Use its actual move, first candidate and first saved reply, with no fresh analysis, write or model call. |
| Start a Review | Reuse the existing grades and usual desktop settings (depth 14, five lines in normal mode, depth 10 in verify mode). Read the plan once if eligible. No additional search or Coach job. |
| Reach a matching moment | One plain-language cue in the existing 3,500-character brief. Drop it first if space runs out. Keep the ordinary prediction and skip the +300 pass here. Other moments follow the existing policy. |
| Ask for more detail | Existing Think deeper limits still apply. Up to two answered Engine questions per Review moment or three per Why Question. A tool turn can cost time and tokens. |

**Measurements.** Local WebSocket round trips on one two-CPU Node 24 workspace, after a warm-up, 100 serial reads per case. One saved 48-ply Review measured 0.58 ms median and 0.90 ms p95. Eight shortened variants of the same game measured 1.36 ms median and 1.86 ms p95. The variants exercise the query, not learning outcomes. This excludes initial grading, browser rendering and network latency. Eight games limit the sample count, not the size of each game or the cost of sorting a very large library. Monitor end-to-end time before expanding the window.

### Budget for future branches

1. **Read first.** Reuse a verified fact when the search settings and draw context match. If no evidence supports advice, leave it out. Ordinary play must never wait on research.
2. **Predict selectively.** Request Maia only when a plausible alternative changes what to teach. Carry rating pool, both ratings, model version and recent history. Record unknown probability mass when only a few moves are checked.
3. **Search narrowly.** For an explicit comparison, test one alternative and the strongest reply first. Start at the saved depth. Spend a second, deeper search only when an unstable verdict would change the lesson. Cap total nodes, elapsed time and branches together. Cancel abandoned work and yield to interactive requests. Unresolved lines stay uncertain.
4. **Use language where it helps.** Give a small model a single task, a named audience, the relevant facts, and a short answer format. Use code for legality, counting, thresholds and move validation. Escalate for an ambiguous question or conflicting evidence only when the answer matters. Avoid a chain of general-purpose agents for each move.
5. **Track the whole experience.** Measure time to the first usable board and first helpful sentence, p50/p95, cache hits, nodes, model calls and billed tokens. Compare with the previous version on modest hardware. More depth is valuable only when it improves the lesson enough to justify the wait.

## Keeping research possible

A future offline evaluator can replay `practiceEvidence` and `choosePractice` at each historical cutoff, using only Reviews available then. Hold out later games, deduplicate repeated positions and group results by player, rating pool and time control. Compare with a simple baseline such as repeating the latest error. Score both future misses per opportunity and false alarms where the player overuses the rule.

Replay can test predictions. To estimate whether coaching caused improvement, separately record which advice was actually shown, whether practice was attempted and how a fresh, unassisted decision went. Version the detector, search settings, policy and prompt. Start with local data and explicit consent before any cross-player study. No telemetry, background mining or cross-player sharing is part of this change.
