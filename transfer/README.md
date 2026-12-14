# Can a player pass without considering the plan?

> **Replay with [0b778b9](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce).** This earlier implementation reproduces the archived grades and captions. The [Decision Book comparison](revisions.md) gives 60, 76 and 117 passes on the same 144 cards under the later rule. Run `python3 -B counts.py` here for the historical tables. The JavaScript checks need a [local reconstruction](../REPLAY.md#history-dependent-replays).

**Yes. A script that received only the initial diagram passed all three moves on 65 of 144 exercises.** It had no engine and never saw the proposal. A second solver given one short engine search passed 80. Giving that solver the actual plan raised its score to 122. These are tests of the exercise. We have no observations of people learning or remembering anything.

Keep the invention exercise as practice. Give a short, checkable comparison after the repair. To measure transfer, use a different game and sometimes hold the opponent’s setup fixed while changing the player’s proposal. See the [prompts and feedback contract](feedback.md).

## One attempt per exercise

A full pass requires a plausible setup, an accepted punishment after the fixed plan, and an accepted repair instead of the plan. The solver commits to all three moves before receiving any verdict. Invalid moves, missing proposals and inconclusive grades all count as unsuccessful in this diagnostic. The player interface should leave uncertainty unscored.

| Solver | First 96 games, 49 cards | Next 160 games, 95 cards | All 144 cards |
|---|---:|---:|---:|
| Rules alone, plan hidden | 22 | 43 | 65 |
| One search, plan hidden | 29 | 51 | 80 |
| Same search, plan visible | 43 | 79 | 122 |

The rules-only solver got the setup and punishment right 80 times. Its repair passed 65 times. Both search-assisted solvers used the second move of their original engine line as the repair. **Under the earlier rule, every time their setup and punishment passed, that repair also passed.** The [stricter rule](revisions.md#what-changed) rejected three such repairs with the plan hidden and four with it visible. On 70 cards, the stored repair was acceptable even after the safe opponent move. On 53 it was too costly and on 21 illegal. Distinguishing when to persist with an idea requires a separate check.

The task still rewards calculation. The plan-aware solver gained 42 full passes and lost none against its otherwise identical counterpart. But a player can often succeed by finding a threat that would work if their opponent simply skipped a turn. A result here cannot distinguish that skill from actively testing the supplied idea.

## A controlled change to the test

Give the solver a single board after the opponent’s move. Ask whether it should play the proposal. Each exercise contributes one good and one bad trial. A simple alarm rejects a move if the opponent can mate immediately or take a non-pawn piece for at least two units after crediting the proposal’s captures and the strongest immediate recapture on that square.

| What changes between trials | Ignore the proposal | Play the proposal before scanning |
|---|---:|---:|
| Usual pair, same proposal after two opponent setups | 218/288 | 284/288 |
| Same dangerous setup, original proposal or accepted repair | 144/288 | 285/288 |

In the first comparison the blind alarm caught 102 dangerous proposals and kept 116 good ones. In the second it still caught 102 and kept only 42. **The 50% result follows from identical inputs and balanced labels.** The plan-aware alarm caught all 144 dangers in both comparisons. This is expected because the generator deliberately selects such tactics. It also raised three false alarms on the accepted repairs, in cases 10, 77 and 255.

For a player study, randomly assign one hidden version per unfamiliar position. Mix in sound original proposals. Hide which move came from the game or engine. Ask for a reply when the player declines, score sound decisions separately and record hints. The simulation above scores recognition only. It neither tests the ability to explain a decision nor shows an effect of training.

## Can feedback name a real difference?

The reference follows the attacked piece through the actual submitted line and the repair. It checks every legal immediate capture of that piece. It limits the explanation to a board fact or one verified conditional line. See [the implementation sketch](feedback.mjs) and [counterexamples](feedback.md).

| Accepted triples | Total | Board facts alone | Including optional searches | Extra roots requested |
|---|---:|---:|---:|---:|
| Stored exercise | 144 | 126 | 140 | 29 |
| Distinct alternatives submitted by the solvers | 88 | 77 | 85 | 16 |

The alternatives come from 76 exercises. In 31 triples the setup or punishment changed. In 57 only the repair changed. A triple counts once per exercise even if multiple policies found it. The optional check uses at most two 150,000-node roots per accepted triple. Coverage counts the cases where a template applies. It does not measure human comprehension or certify that the displayed fact explains the entire evaluation.

The first implementation withheld terminal responses. It produced 125 local facts and 139 total captions for the stored examples at 30 extra roots. Case 220 revealed an immediate mating response. Checking that on the board added one caption and removed one search. This was an exploratory refinement on these data. No other output changed. The four remaining abstentions involve several immediate captures or a different tactical idea.

## Sample and method

The input was the [same 256 completed public games](../selection/METHODS.md#sampling) used in the selection study, one per focal account. Within each of four supplied strength bands, the first 24 rows formed the initial sample. The next 40 formed the replication sample. The sets are disjoint by game. No game IDs or usernames overlapped the earlier 576-game pool. The two policies using engine shortlists remained fixed for both samples. The rules-only solver and caption templates were exploratory.

The shared generator selected up to one card per game using the recorded player side. The costly branch was actually played in **13 of 144** cards. For every retained card, the shared public grader accepted the example proof, accepted the repair, rejected the proposal after the dangerous setup and accepted the proposal after the other setup. The generator and grader used the same Stockfish 18 Lite single-thread build, full legal history, fresh hashes and 150,000-node verification roots. The source grades nominate moves. The independent discovery screen uses 6,000-node roots. Search estimates can change with budget.

The [policies](solver.mjs) see no historical continuation or stored solution. The rules-only solver considers quiet or capturing setups without check, lets the same piece move twice across a hypothetical pass, and looks for a favorable capture. It ranks candidates by immediate exposure, captured material, attacking piece cost, short gain and proximity to the center. Its repair minimizes exposure, then favors material gain, moving the threatened piece and centralization. It omits some rare cases such as en passant threats.

The other solvers see a single 24,000-node, five-line search at the initial FEN without history. They take the first non-checking setup with a short tactical witness and a candidate repair. One scans after a hypothetical pass. The other first plays the proposed move. A pass is an analytical device and is never presented as a legal chess move. The same family of engines and a related tactical screen produce the cards and check answers, so high solver scores are unsurprising. No result estimates human difficulty or rating gain.

## Reproduce the checks

Use Node 24 with the [counterplay checkout at 0b778b9](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce) and its locked dependencies installed. The [later checkpoint](revisions.md#replay-both-versions) changes both grade thresholds and wording. Run these commands from this appendix. The first command needs only Python 3. Run the Node commands in the [private working copy](../REPLAY.md#history-dependent-replays) with restored histories.

```sh
python3 -B counts.py
export OPEN_CHESS_COACH=/absolute/path/to/OpenChessCoach
node replay.mjs
node replay.mjs --recorded
node check-feedback.mjs
```

The default replay checks all 144 boards, each solver’s submissions, all alarm decisions and local captions. The recorded version also checks grades and optional continuations using 1,959 stored search results. [The application comparison](check-feedback.mjs) checks 244 submissions, including [twelve additional lines](examples.jsonl) from the four built-in examples. It verifies the text, withheld explanations, search counts, piece color and type, and legality of the continuations. It found 210 immediate captions and 235 after 51 additional searches.

For fresh single-threaded Stockfish 18 Lite checks, start with one case or the examples in the feedback note. The last command reruns the full 144-card analysis and can take several minutes.

```sh
node replay.mjs --engine --case=10
node replay.mjs --study
node replay.mjs --engine
```

The study option compares the guard, knight, promotion and mating lines at 150,000 and 450,000 nodes. The engine option regenerates the shortlists, verdicts and conditional continuations. A different engine build or grading revision may change them.

### Rebuild the exercise selection

To check which games produced exercises, including the 112 that produced none, follow the [selection rebuild](../selection/rebuild/README.md) through `reviews.mjs`. Keep its grades local. With `OPEN_CHESS_COACH` still pointing to the counterplay checkout, run the following from this appendix.

```sh
node check-supply.mjs /path/to/selection-work/fresh-grades.jsonl
```

The script groups the 256 rows by rating band in source order. It takes the first row from each band, then the second and so on. This is the one-based case numbering used here. It reruns discovery using 4,059 stored searches and compares every selection, rejection, board, history, proposed line and costly-branch flag. Discovery and card grading share some searches.

### What is included

The [search data](searches.json.gz) retain depths, move prefixes and scores for 4,805 distinct requests across discovery, grading and selected examples. The [reader](recorded.mjs) looks up a SHA-256 hash of the serialized board, history, node budget, move restrictions and, for a shortlist, number of lines. A missing request stops the check. Matching these readings verifies the calculation under the original search results. Only a fresh search tests their stability.

The [card diagrams](diagrams.jsonl) and [alternative](alternatives.jsonl) files omit account details, ratings, links, timestamps and later game continuations. The diagram file replaces each long sequence with its resulting position, ply count and a checksum of the original row. Restore those sequences locally for repetition-aware searches. **The public positions and move sequences remain [linkable to their source](../PROVENANCE.md).** Keep raw games and grade exports outside the appendix.

Each card’s `line` contains the safe setup, dangerous setup, proposal, punishment and repair in that order. The five `alarms` record the chosen capture or mate after a pass on each setup, after the proposal on each setup, and after the repair on the dangerous setup. Within each pair, the dangerous setup comes first. A null entry means no alarm.
