# What should I notice first?

**A design for OpenChessCoach · finished games and practice**

Imagine a player who knows to develop pieces, fight for the centre and look for checks. On move 11 they see a check and a free bishop. What makes one idea urgent **now**? A useful Review leaves them with a question they can remember at the board.

> **White to move.** Before you give check, look at the piece that can take your bishop. After Bxf7+, Black's rook takes it. Your a-pawn can take the bishop on b4 right now. Which capture would you prefer?

This is a worked example from the [sample game](../../packages/shared/src/sample-game.ts), written for a beginner. Let the Player try the move before showing the answer. The next turn makes an even better lesson.

## One game, three different coaching decisions

| White's turn | What White chose | Maia's first choice | What to teach |
| --- | --- | --- | --- |
| 11 | Bxf7+ · Mistake · 0.9% | axb4 · Best · 60.3% | Check what can take your checking piece. Compare that with taking the bishop now. |
| 12 | Bg5 · Mistake · 2.2% | axb4 · Mistake · 35.9% | **The good move from one turn ago is now a mistake.** Replay the two boards. Ask what changed after the rook came to f7. Check Ng5 with the Engine. |
| 23 | Rc5 · Good · 2.9% | Qc2 · Good · 17.7% | Accept the Player's choice. Spend the time elsewhere. |

These are model probabilities for individual moves, never observed percentages of people. For a reproducible comparison, the test used the game's moves and ratings, **simulating a blitz game** by changing the Classical event label in a temporary copy. Maia saw 1456 against 1645. This does not establish how classical players behave. The normal fixture without a comparable profile rating correctly declines comparison.

**Player** — “Can I still take the bishop?”

**Coach** — “Look at your knight on f3 first. Black’s pawn on e4 can take it. If you play axb4, Black plays exf3. Ng5 moves the knight out of danger.”

This is an illustrative rewrite of the checked facts. In a local run with Maia and the fake Coach, the Engine tool received `{"line":["axb4"]}` and returned **exf3**. The wording above is a target for the real Coach.

Only one of twelve disagreements in this game was a clear missed opportunity by the rule below. A score built from agreement alone would waste most of the Player's attention.

## How the pieces fit

~~~mermaid
flowchart LR
  G[Finished game and rating] --> M[Maia ranks likely moves]
  G --> S[Stockfish grades the game]
  M --> V[Check missing alternatives with Stockfish]
  S --> V
  V --> D{Choose one lesson}
  D -->|Both sound| A[Accept and move on]
  D -->|A useful contrast| C[Coach explains one priority]
  C -->|Missing evidence only| T[Bounded Engine tool]
  T --> C
  C --> P[Player tries a related position]
  P --> R[Measure the next independent attempt]
~~~

**Maia proposes** what someone might play given the last eight positions and ratings. A second pass at +300 can suggest a learnable alternative. It cannot tell us a person's motive. **Stockfish checks** concrete consequences at a stated search budget. Close calls can change with depth. **The Coach teaches** one contrast using checked facts and the Player's own words. Ask “What were you trying to do?” before attributing a thought. Never let a fluent explanation supply a missing chess fact.

### What exists and what changes

- **Already in the app** — graded tempting moves, one sound alternative predicted more often at +300, questions about the Player's reasoning, switching sides to find a reply, and Lessons that change a single clue. See [the original prediction experiments](human-move-prediction.md) and [the Engine tool](../../packages/shared/src/coach/engine-tool.ts).
- **Comparison proposal** — run `npm run -s coachctl -- review --game 1 --compare` against a paired instance with a saved Review, known rating and local Maia. The paired API is `review.compare`. It samples up to 24 decisions evenly from the Player's turns with at least two saved candidates. Strengths are Best/Good choices where Maia's first choice is a Mistake/Blunder. Weaknesses reverse that test. Both lists contain one-based plies. No new screen, profile write or remote fallback. A single example is evidence about that turn only.
- **Explanation proposal** — recover Maia's ranking across the Engine's lists. Select one serious error with a reply or consequence. Focus on the actual error when the Player made one. In a Why Question or Review moment, explain the appeal, show the reply and end with one thing to check. Respect the question and skip unsupported claims. Use the existing Think deeper tool when necessary.

## What I would build next

| Priority | Player experience | How it works and the extra work |
| --- | --- | --- |
| 1 · What changed? | “You were right to want axb4. When did that stop working?” Slide between turns 11 and 12. | Match a legal move across consecutive own turns. Require a Good/Best to Mistake/Blunder reversal. Recheck both at the same depth and show the changed reply. At most two searches per shortlisted pair, one explanation on opening it. |
| 2 · Test the plan | “I wanted to open the diagonal.” Ask the Player to point at the bishop and play their intended follow-up. | Have the Coach extract the plan, target and expected reply. Validate the moves. Compare the intended continuation with Maia's likely reply and the strongest defence. One prediction, up to two branch checks, one follow-up. Ask for clarification when a square is ambiguous. |
| 3 · Teach the exception | “When can I safely ignore that threat?” Present two similar positions from the Player's games in random order. | Index verified facts such as a defender leaving or a forcing check. Retrieve a contrasting example with the same tempting idea and opposite grade. Check both before serving. No generation on the attempt. Explain after both answers. |
| 4 · Show a strength | “You spotted the safer recapture. Can you show me why?” | Reuse a strength from the comparison. Hide the Engine line and ask for the opponent's reply to Maia's move. Reward the explanation only if the line supports it. One cached lookup or one search. |
| 5 · Choose a week of practice | “I keep missing loose pieces. Show me three examples from my rapid games.” | Translate the request into validated filters on saved games, sides and board facts. Count opportunities as well as misses. Retrieve before calling the Coach. Offer three short attempts and one summary. Keep a non-matching game for a later test. |
| Research · Opening preparation | Find sound positions where a natural defence is costly, and prepare for the best defence too. | See the offline experiment below. Keep this out of live play and the beginner Review. |

### From a single comparison to a reliable profile

A top choice can have only 18% probability. For a stronger baseline, grade the most likely moves until a search cap is reached. Sum the probability of checked Mistakes and Blunders as **B**. Let **U** be the probability of all unchecked moves. Model error probability lies between **B** and **B + U**. For example, 25% known errors with 15% unchecked gives 25–40%. Never silently assign the remaining moves a zero cost.

Group opportunities by a board fact visible **before** the choice. Compare observed errors with both bounds across games, keeping rating pool and time control separate. Start with a proposed minimum of 20 relevant turns across five games. Resample by game, withhold a direction when uncertainty spans zero, and validate those thresholds on held-out games. Check calibration against actual players by rating band. Show the denominator and two replayable examples. Let the Player correct the theme. A model comparison alone cannot establish a percentile.

### Opening research, offline

Start with 100 positions from a repertoire after a candidate move. Deduplicate transpositions for Engine work while keeping the histories for Maia. Reject lines that fail against best defence. Predict the opponent's replies at the target rating and grade the first three. Sort by the probability-weighted loss of winning chances for the defender, reporting uncovered mass. For example, a 40% reply costing 15 percentage points contributes six points. Verify the best defence and the punishing continuation deeper on the top five. Reverse colours and check how easy the continuation is for **you**. Discard lines that depend on finding an implausible only move yourself. Only then ask the Coach for one preparation card per finalist. Validate against held-out master games before trusting estimates at the top of the rating range.

## Time and inference budget

Measured on one two-CPU cloud workspace with Node 24, one-thread Maia-3 5M WASM, a saved Review and verify-mode Stockfish at depth 10. A local test harness injected the checksum-verified model into the comparison service and timed the paired request. These four runs illustrate scale, not production percentiles.

| Work | Time or call budget |
| --- | --- |
| Load Maia once | 1.45 s, excluding download |
| 24 decisions, first comparison after load | 1.31 s total, 1.25 s in Maia, three single-line Engine requests, zero LLM calls |
| Same comparison, three repeats | 0.84, 0.65, 0.68 s with warm caches |
| Focus one mistake in a brief | Zero additional predictions or LLM jobs. Think deeper still allows up to two answered Engine questions per Review moment or three per Why Question. Tool turns may add tokens and latency. |
| 100 opening positions, illustrative | At 30 ms per warm prediction, about 3 s for Maia. With 300 serial searches at an assumed 250 ms each, add 75 s. At 2 s each, add 10 minutes. Excludes initial screening, deep verification and prose. |

**Keep the board responsive.** Run comparison on request. Reuse saved lines. For future batch work, cancel on navigation, pause behind interactive searches and cache Engine results by position, draw context, version and search settings. Cache Maia separately by history, both ratings and model version. Check legality and repetition on the actual game. If the model is missing, keep the ordinary Review. If no line supports an explanation, ask the Player to try a move or skip it.

**Measure learning.** Compare the current Review with one that teaches a single priority. A week later, give a fresh position with the same cue and another where the rule would be wrong. Score the first unaided decision in both. Track unsupported claims, time to the first useful sentence, p50/p95 latency, searches and billed tokens per completed lesson. As a planning example, five 2-second serial Coach responses take 10 seconds before tool delays. Measure the actual provider before setting a target. Expand only if players improve on the new positions without overusing the rule.
