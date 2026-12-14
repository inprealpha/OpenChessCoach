# Testing a chess plan against legal replies

An ordinary engine variation answers what to play if both sides can adapt. A student may be asking a different question. *Can I play this first and still do what I wanted next turn?* A useful opponent for that question may differ from the opponent in the principal variation.

The core lives in the `src` directory in `plan.py`, `witness.py`, `exchange.py` and `ask.py`. It takes an explicit, testable intention and returns legal witnesses, options and search estimates. It uses no language model, network service, personal history or learned player profile. The language model's proposed role is to clarify the student's intention, choose what to test, and teach from the results. This experiment tests the evidence available to that model.

Start with [the worked lesson](LESSON.md), [a timing question](TIMING.md) and [the measured comparisons](RESULTS.md). [The design note](DESIGN.md) distinguishes the fixed analysis from later checks.

## Run locally

The [worked lesson](LESSON.md) and interactive examples below can be read or tried directly. Run all commands that read the case records in a [private working copy](../REPLAY.md#history-dependent-replays). The original timing keys affected randomized baselines, so this step must restore both keys and prefixes before scoring.

Use Python 3.10 or later and the Python dependency in `requirements.txt`. Numerical analysis requires a local Stockfish executable. The research run used Python 3.12, chess 1.11.2 and Stockfish 17.1, one thread, 4 MiB hash, with a new engine game for each search. No engine, neural weights or external services are included.

```sh
python -m pip install -r requirements.txt
python src/test_plan.py
python src/study.py --logic
python src/verify.py
python src/verify_more.py
```

These checks use the restored records. Verify the published files with `sha256sum -c SHA256SUMS` in this chapter of the original release. The optional `python src/verify_more.py --slow` also recomputes the structural stress tests. Run commands from this directory. The next question needs no engine.

```sh
python src/ask.py --history "e4 c5 Nc3 d6 Nge2 Nc6 d4 cxd4 Nxd4 e5 Ndb5 a6 Na3 b5" \
    --played Nd5 --hold d5 --backup e4 --related --challenge --mode facts
```

For numerical estimates, put Stockfish on the path or set `STOCKFISH` to the executable's full path. Supply ordinary SAN moves without move numbers. The optional integration test `python src/smoke.py` exercises all three engine modes. A fresh run uses a single Stockfish process at a time.

```sh
export STOCKFISH=/path/to/stockfish
python src/ask.py --history "e4 c5 Nc3 d6 Nge2 Nc6 d4 cxd4 Nxd4 e5 Ndb5 a6 Na3 b5" \
    --played Nd5 --hold d5 --backup e4 --mode full --nodes 65536

python src/ask.py --history "e4 c5 Nc3 d6 Nge2 Nc6 d4 cxd4 Nxd4 e5 Ndb5 a6 Na3 b5" \
    --played Nd5 --hold d5 --backup e4 --after Nf6 --test Bg5 c4 --nodes 65536

python src/ask.py --history "e4 e5" --played d3 --instead d4 --mode ordinary

python src/ask.py --history "e4 c5 Nc3 d6 Nge2 Nc6 d4 cxd4 Nxd4 e5 Ndb5 a6 Na3 b5 Nd5 Nf6" \
    --played c4 --after b4 --next a3c2 --mode facts
```

The optional `--challenge` flag asks whether an opposing pawn could ever take this stationary knight. A capture result includes a legal example, possibly requiring cooperation. Immunity requires a geometric proof. A search miss is inconclusive. The optional `--related` flag uses `twins.py` and `restoration.py` to search legal histories for one-pawn differences. In the first example it creates both the ...e6 chase and the ...exd5 capture without editing a position.

The first probe compares keeping the same knight with permitting an immediate recapture from e4. It tests a physical condition through Black's next two moves, stopping at the first exchange. A legally available capture can be a terrible choice. The second probe tests two continuations on the same board. It finds legal recaptures and any captures on lines exposed by taking the knight. Separate engine groups estimate what taking costs the defender. The continuation checks also compare each tested move with an unrestricted search after the defense. The third probe distinguishes playing d2–d4 in one move from reaching d4 via d3. The exact double push disappears when the pawn moves to d3. The destination can remain available. The last command accepts a player-specified next move even when the first move is needed to make it legal. Here c4 clears c2 for the knight on a3. Use `--after` if the player meant the step only against one particular reply. Without that condition the legal check covers every reply. Ordinary and short modes estimate only a subset of them.

## What to ask and what to trust

1. **Read the student's idea back.** If the student named a plan, preserve it. If they did not, offer a conditional example or ask one concrete question. “If they take the knight and your pawn lands on d5, has your plan worked?” A move alone does not reveal an intention.
2. **State a deadline and a fallback.** Is the goal to develop a particular bishop next turn, move any home minor, play a particular pawn push, or keep occupying a square after an exchange? If no observable test fits, request the first concrete step. Stop using an interpretation once the student rejects it.
3. **Prove what can be proved.** Replay the history. Enumerate legal moves, including checks, pins and captures. A geometric proof can cover an entire future game. An exhaustive short test can establish legal availability up to its stated deadline. Neither assigns playing value.
4. **Price both responses on the same board.** After a candidate defense, compare the best continuation carrying out the intended step with the best continuation declining it. Search a separate ordinary root to check whether the original proposal makes sense at all. A losing move can execute a plan perfectly.
5. **Choose one contrast.** Show the student's idea, the opponent's resource and a way to adapt. A matched legal sibling makes a good transfer test only when its difference matters. Ask the student to predict before revealing the answer.

A language model can propose a legal action or a narrow success condition. The board service resolves it and returns typed evidence. A response renderer should bind every chess assertion to its stored history, side, move path, condition and deadline. Exact statements, finite-search estimates and learner hypotheses need distinct wording. If a proposed sentence claims permanence, uniqueness, necessity, an exact player motive or a causal explanation, require specific supporting evidence. A free-form model promising to stay factual is insufficient. No production language renderer or end-to-end language evaluation is claimed here.

### How a coach can consume a reply

Use `history_uci`, `proposal`, `conditional_goals` and the named defense, if any, as the identity of the question. Keep the original player wording alongside it. Discard references when the player changes the board, deadline or intention. A move may be legal in two positions for different reasons.

| Returned field | Defensible wording | Claim to withhold |
|---|---|---|
| `specified_reply.legal_choices` | “After ...b4 you can play Nc2.” | “Nc2 is best.” |
| `pawn_test.status` equal to `immune` | “No opposing pawn can ever attack this square as a pawn.” | “The knight is safe from exchanges.” |
| `pawn_test.capture_line` | “Here is a legal example if both sides help.” | “Your opponent will play this.” |
| `continuations` after a named defense | “After ...Nxd5 the bishop can take the queen.” | “...Nxd5 is illegal.” |
| `continuation_checks` and `estimates` | “Here is the search estimate for each choice at this budget.” | “Every stronger continuation has been excluded.” |

For example, when the player says “I played c4 so that I could retreat if they pushed b4,” the last command above tests that particular condition. If the player then says the purpose was to recapture on d5, replace the question. Use the second command to examine **c4** against **...Nxd5**. Return the legal recapture and its consequences before discussing an engine preference. Do not keep optimizing a goal the player just rejected.

## The opponent's decision

Let A be the student's proposed first move and G their stated next step. For every legal opponent reply q after A, split all legal next moves into those satisfying G and those declining it. Search each nonempty group separately, in centipawns from the student's side.

| Symbol | Meaning |
|---|---|
| k(q) | Best estimate among moves executing G |
| r(q) | Best estimate among moves declining G |
| u(q) | max(k(q), r(q)), the estimated value if the player adapts |
| v | min over q of u(q), the ordinary guarantee in this finite model |
| c(q) | u(q) − v, the opponent's cost of choosing q if the student adapts |

For a diagnostic exit cost L, allow the student to abandon G by paying at most L in a hypothetical score. The difference between the two guarantees is

```
T(L) = v − min_q max(k(q), r(q) − L)
     = max_q [min(L, u(q) − k(q)) − c(q)].
```

An empty group has value negative infinity. The exit cost prevents a ridiculous reply that gives up a queen solely to interrupt the plan from automatically becoming the lesson. For finite scores, T stays between zero and L. Nested goals use a shared partition by the vector of outcomes, so relaxing a goal cannot artificially make the estimated commitment cost larger.

The main threshold has a simple interpretation. **T(100) ≥ 50** exactly when some defender reply costs at most 50 cp if the student adapts and makes executing G score at least 50 cp below v, or makes it impossible. For an arbitrary margin, `least_cost_reply` finds the lowest opponent concession that can push G below v by that margin. No preference prior is required. The scalar ranks replies for a diagnostic. It never measures the actual loss from A, a user's willingness to sacrifice material, or the internal reason a chess engine prefers A.

In ordinary mode the engine selects four replies with a single MultiPV search by default. Set `--lines` to 1, 4, 6 or 8 to vary this shortlist. Its allowance is 384 nodes times the number of nonempty move groups across all replies. Short mode first evaluates all groups at 384 nodes each. It alternates replies that minimize ordinary value and replies that minimize the hypothetical value, skipping duplicates, and searches four replies more deeply. In short mode multiple goals use the union of their shortlists. A shortlist can miss a resource and overestimate v. Full mode covers every legal reply and still has finite engine depth. The search reads UCI events through the last complete depth with unbounded, distinct PVs. An interrupted aspiration-window bound is never used as a point score.

## Exact evidence beyond a short line

A black pawn attacking d5 would have to stand on c6 or e6. For each remaining pawn and each attacking origin, count available forward ranks and required file changes. Every file change consumes a capture and at least one rank of progress. Ignore blockers and give the pawn every possible capture. If no origin is reachable even under these generous conditions, no legal future can bring a pawn attack. A nonempty set is only an overestimate. The test also catches an f7-pawn that could become an e6-pawn by capture. The unit tests compare the formula with an independent empty-board walk over 6,144 combinations of square, color and pawn origin.

A cooperative counterexample has a different burden of proof. The `witness.py` search first checks for a legal immediate challenge, then looks for a challenge in three plies. In unresolved cases where a pawn could attack by changing file, it tries to move a single opposing piece onto that pawn’s capture square in two or three turns. The search is capped at 384 legal defensive attempts per candidate and 4,096 overall in this last phase. It tries to extend each challenge to a legal capture of the original knight by the same pawn.

A separate checker replays every move, rejects positions where the game ended, checks that the knight stays on the original square and requires a legal pawn capture at the end. The checker for a negative answer walks an empty board allowing every diagonal capture. Unknowns are possible. An attack without a verified capture is returned separately. Neither a bounded search miss nor an example that requires cooperation is grounds to call a move good.

For a related position, `twins.py` changes a historical pawn push between one and two squares, then replays the actual intervening moves. `restoration.py` can put the original pawn back on its home square by using the extra turn to split a different double push. It checks a legal history, the same side to move, castling rights, legal en-passant rights, clocks and identical piece placement apart from that pawn. Changing one pawn can still alter many features. This is a test of transfer and of possible counterexamples, with no claim of isolating a single evaluation mechanism.

## Reproduce the measurements

```sh
python src/report.py
python src/diagnostics.py
python src/baselines.py
python src/sensitivity.py
python src/probe_posts.py
python src/witness.py
python src/exchange_coverage.py
python src/twins.py
python src/restoration.py
python src/demo.py
python src/study.py
python src/timing.py
python src/deterrence.py
python src/tempo.py
```

To re-search from scratch, make an empty working directory, copy the `src` directory there, and create a `records` subdirectory containing only `cases.jsonl` and `posts.jsonl` from the supplied records. The two long benchmark stages support resuming. The original 40 cases are the first portion of the expanded audit.

```sh
python src/bench.py reference
python src/bench.py audit --extend
python src/rootcheck.py direct
python src/rootcheck.py traces
python src/baselines.py --run
python src/sensitivity.py --run
python src/probe_posts.py --run
python src/witness.py --run
python src/exchange_coverage.py --run
python src/twins.py --run
python src/restoration.py --run
python src/demo.py --run
python src/study.py --run
python src/timing.py --run
python src/deterrence.py --run
python src/tempo.py --run
python src/verify.py
python src/verify_more.py --slow
```

Search results depend on engine version, executable, NNUE files and budget. Wall time also depends on host load. Use a clean directory when changing a budget or engine. The offline CLI returns legal facts if the engine is missing. If a reply in scope ends the game before the planned turn, the comparison is inapplicable. The replay checks verify legal paths, goal membership, presence of every reply and several consistency properties. Engine scores require a fresh engine run for reproduction.

## Records

Each restored case contains a legal UCI prefix, the played proposal, the alternative and an observable goal. The `records` directory holds the measured data. A search triple records score, a UCI line and completed depth. In `reference.jsonl` and `audit.jsonl`, a reply maps to two such triples for executing and declining the goal. A null group means no legal move meets that condition. The score uses the side to move at that search root. Thus an ordinary search for a reply just after A has the opposite sign from a continuation group after the reply. The reports and `ask.py` perform the conversion. Magnitudes around one million are ordering sentinels for forced mates and should never be read as centipawns. The cost arrays record nodes, engine calls, calls ending on an incomplete bound and wall seconds.

## Source and scope

The study uses 256 rated Lichess games from [a public convenience mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212). The mirror describes team-based collection. The [public cohort recipe](../selection/rebuild/cohort.py) reconstructs both samples. The [rebuild guide](../selection/rebuild/README.md) documents the engine settings. The source CSV has SHA-256 `e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129`. The additional cohort excludes the earlier sample's players and games, uses at most one game for either player, and chooses 64 games per pregame rating band using cutoffs at 1200, 1500 and 1800. The clock filter is 480 ≤ initial seconds + 40 × increment < 1500. Games need a valid timestamp and at least nine plies. This is a convenience sample, with no claim that it represents a product audience.

The public diagrams give positions, legal proposals and minimal screening data. Reconstructed inputs add the preceding moves. The upstream archive, usernames and full grading export are omitted. [sample.py](src/sample.py) and [posts.py](src/posts.py) document extraction from the original depth-10, five-candidate grading export. The first script hashes the archive’s game ID for selection. The public cohort recipe drops that field. The [case checker](rebuild_cases.py) restores it in memory from the original public CSV. Begin the replication with the [timing diagrams](records/diagram-cases.jsonl) and [placement diagrams](records/diagram-posts.jsonl), restoring both before running the original analysis. The public positions and prefixes remain [linkable to the games](../PROVENANCE.md). The reconstructed inputs are sufficient for each reported search after extraction. The separate teaching cases and structural studies reuse games from the same source. They are exploratory, especially the hand-selected Sicilian lesson.

## How to test transfer

No player was asked to supply an intention or take a learning test. The next study should compare two credible coaching experiences.

* **Before feedback**, show a position from a completed game. Record the participant's preferred move, intended follow-up, anticipated defense and confidence. Offer “I don't have a plan yet” as a real option. Determine eligibility before randomization. Record how many prospective sessions have no supported test.
* **Randomize by player**, stratified by baseline strength and type of decision. Both arms get the same amount of time, the same engine budget, the same number of board demonstrations and one prediction question. One receives a strong ordinary explanation of the best continuations and the position. The other receives the same core advice with the player's intended step tested against a defense and a fallback. Let the participant correct any mistaken interpretation. Include unsuccessful exchanges in the analysis.
* **Test the principle after a week.** Use a pair of unseen legal positions from other games, one supporting the plan and one in which the resource changes the answer. Randomize order, omit coaching and withhold feedback between them. The primary outcome is a single success indicator per player. Require an acceptable move in both positions and a correct explanation of the decisive condition. A player who always follows the named rule should fail one of the two tests.
* **Set acceptable answers in advance.** Two independent chess instructors should admit multiple good continuations and review engine disagreements. Grade explanations without showing treatment assignment. Record immediate sibling-board performance separately from the delayed transfer score. Also track false certainty, serious factual errors, requests for clarification, abandoned sessions and time.
* **Report the difference in success rates** with a 95% confidence interval. Include every randomized participant, count missing delayed tests explicitly and show how conclusions change under different assumptions about missing outcomes. An illustrative two-sided comparison of 50% versus 60% success at 5% significance and 80% power needs roughly 390 completed participants per arm before attrition or design adjustments. Those rates are planning assumptions. Run a smaller usability study first to estimate retention, agreement between graders and the fraction of supported intentions.

A better response to a puzzle can coexist with worse transfer. The release decision should depend on the delayed result and factual safety, with the criteria fixed before enrollment.

## Optional check of the case selection

Use the [selection rebuild](../selection/rebuild/README.md) through `reviews.mjs`, including all 256 additional games. From this directory, run the following with Python 3.12 and `chess==1.11.2`. The checker uses the [shared import helper](../delayed/rebuild_inputs.py). It verifies the game moves and metadata, reruns the screens and compares the selected rows to both archived files. It prints only counts. Keep the CSV and rebuild outputs local.

```sh
python3 -B rebuild_cases.py /path/to/games.csv /path/to/selection-work
```
