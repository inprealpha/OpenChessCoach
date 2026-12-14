# Which turn deserves a second look?

**With a saved review and the model ready, use up to four local move forecasts to pick a practice turn.** In 256 finished games, the rule found a recorded error in **153** using the original depth-10 grades. The same shortlist without forecasts found **93**. With a separate engine judging those choices, the counts were **130** and **84**.

A [fresh test on 768 games](january/README.md) asked how to handle moves outside the engine's top five. Giving them partial weight found **472 recorded errors against 435** for the branch's listed-error rule. The gain was **4.82 percentage points** (95% interval 2.47 to 7.16). This is a candidate improvement to the picker.

This measures how often the selected position held a recorded error. Nobody received this practice. We cannot tell whether players would repeat the move or benefit from a prompt.

[Methods](METHODS.md) · [First two studies](TABLES.md) · [Rebuild from public games](rebuild/README.md) · [January test](january/README.md)

## The obvious move and the tempting one

Consider this public game from Black’s side. Both examples omit names and identifiers. The move sequences can be matched to the public source games.

```text
1.e4 e5 2.Qf3 Nc6 3.Bc4 Nf6 4.g4 h6 5.h4 Bc5
6.g5 hxg5 7.hxg5 Rxh1 8.Kf1 Rxg1+ 9.Kxg1 Nd4
10.Qe3 Nxc2 11.gxf6 Bxe3
```

The saved review lists up to five engine choices. Call Best and Good moves **sound**. Shortlist the four turns with the smallest fraction of listed sound moves among all legal moves. Then use Maia-3 to predict human moves from the position, recent play and both ratings. Choose the turn with the most forecast probability on **listed errors**.

| Black to play | Listed sound / all legal | Probability on listed errors | Recorded move | Original grade |
| --- | ---: | ---: | --- | --- |
| After 7.hxg5 | 1 / 41 | 1.7% | 7…Rxh1 | Best |
| After 6.g5 | 2 / 37 | **73.3%** | 6…hxg5 | Mistake |
| After 5.h4 | 2 / 30 | 26.7% | 5…Bc5 | Blunder |
| After 11.gxf6 | 2 / 28 | 5.4% | 11…Bxe3 | Best |

The smallest fraction points to taking the rook on h1. Maia assigned that move 83.6% probability. One turn earlier it assigned 73.3% to 6…hxg5, where the engine preferred 6…Nd4 or 6…d5. The forecast moved the question back a turn. Both cross-checks graded the pawn capture as an error and the rook capture as sound.

**A miss illustrates the limit.** In `1.e4 e5 2.d4 Qe7 3.dxe5 Qxe5 4.Nc3 Bc5 5.Nf3 b5 6.Be3 b4 7.Nd5 Qxb2 8.Bxc5`, the fraction alone selected White’s mistake 6.Be3. Maia gave that move under 1% probability. The forecast rule selected 8.Bxc5, which was Best. Both cross-checks agreed on which turn had the error. The original evaluation still favored White at +3.60 after 6.Be3.

The score for a position ignores the move that followed it. That move still determines which later positions exist in the finished game. This test cannot establish when a coach should interrupt live play.

## How often did that work?

We studied **576 games from 48 accounts**, using 16 accounts for development and 32 for testing. After seeing those results we changed the shortlist from a count to a fraction. We fixed ten rules for an additional **256 games with disjoint usernames on both sides**. Both samples came from the same historical [public Lichess mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212). These games date from 2013–2017. Overlap with Maia training data is unknown.

Related studies of coaching and delayed practice reuse games from the 576. Analyses of intent and replies reuse the 256. They answer different questions with overlapping evidence. The January test excluded every game and username in the mirror.

Each rule selected one turn per game. D10 and D14 are Stockfish 18 Lite searches at depths 10 and 14. The separate native check used Stockfish 17.1 at 180,000 nodes per position. All columns grade the **same D10 selections**. Errors include Inaccuracy, Mistake and Blunder. Severe includes the last two.

| Rule | D10 errors | D14 errors | Native errors | Native severe |
| --- | ---: | ---: | ---: | ---: |
| No review, prefer a turn after a capture | 62 | 60 | 68 | 31 |
| Uniform draw from reviewed turns | 67 | 55 | 58 | 35 |
| Fewest sound choices, then largest gap | 62 | 61 | 58 | 49 |
| Smallest sound fraction | 93 | 86 | 84 | 69 |
| Fraction, then two forecasts | 123 | 111 | 107 | 85 |
| Fraction, then four forecasts | **153** | **135** | **130** | **101** |
| Four forecasts weighted by engine loss | 135 | 127 | 123 | 99 |

Under the native check, adding up to four forecasts to the fraction rule found errors in 64 additional games and missed errors in 18 others. The net gain was **18.0 percentage points** (paired 95% interval 11.3 to 24.6). The gain for severe errors was 12.5 points (5.9 to 19.1). Weighting by engine loss found larger average drops, with an uncertain difference in error counts.

The original grade can favor a selector built with that engine. In all 23 disagreements on the forecast selections, D10 called the move an error and the native check called it sound.

**For ordinary review of the biggest known slip, use the recorded losses.** Choosing the largest found **224** native errors. In a practice exercise about whether to keep or change a decision, including sound moves leaves room to practice staying with the original idea. Whether that mix helps is an open question.

## Would a deeper review select the same turn?

The [Second look branch](https://github.com/inprealpha/OpenChessCoach/blob/9dd253981783a371527e3e69017281ea7dc81260/packages/backend/src/practice.ts) matched the independent selection on all 256 games with no review, with saved D10 choices alone and with a loaded model using game ratings. Selection used 931 forecasts across 6,099 reviewed turns and no new engine searches. Reopening an offer needed no forecasts.

The desktop normally uses D14. We rebuilt the selections at that depth on all 256 games with one search thread for reproducibility. The forecasts chose the same turn in just **126 games**. Of 130 changes, two original picks became ineligible, 69 fell outside the shortlist and 59 stayed on it while another turn won.

With the rebuilt choices the native check found **137 errors with forecasts and 95 without**. That gained 16.4 points (95% interval 10.2 to 23.0). Selection used 926 forecasts across 5,936 eligible turns. The advantage persisted even though the actual practice questions often changed.

![Paired differences in error discovery for D10 and D14 selections, with 95% intervals](comparison.svg)

Each line compares the forecast rule with the fraction alone at the same input depth. The first three lines change only the judge. The final two rebuild both selections. The D14 rebuild is exploratory.

## What can we predict about one player?

The first eight games for each of the 32 test accounts supplied history. The last four yielded 3,384 eligible decisions across 125 of 128 games. AUC measures how often a score ranks an error ahead of a sound decision by the same player, with half credit for ties. Players count equally. Chance is .500.

| Ranking signal | D10 AUC | Native AUC |
| --- | ---: | ---: |
| Engine and Maia disagree on their top move | .581 | .587 |
| Personal error rate in the same broad situation | .531 | .520 |
| Probability on listed errors | .676 | .627 |
| Listed errors plus a partial weight for unlisted moves | .792 | .736 |
| One minus probability on listed sound moves | .779 | .729 |
| Same base score with both ratings fixed at 1500 | .774 | .720 |
| Base score adjusted by personal history | .778 | .727 |
| Base score after checking one omitted candidate when available | .825 | .765 |

**Do not present one minus the listed sound probability as a personal failure probability.** This base score includes every unlisted move. It averaged 33.5% against 19.5% observed D10 errors. At the highest-scoring turn per game it averaged 84.9%, yet only 43.2% were native errors. Of 824 unlisted moves, 365 were sound at D10 and 401 under the native check.

**An exploratory adjustment helped.** In the first eight games of each development account, 484 of 889 unlisted moves were D10 errors. Weighting unlisted probability by this fraction reduced the mean squared forecast error against native labels from .180 to .144 when each test player counted equally. Adapting that weight to each player’s earlier moves gave .143. Even the pooled score averaged 66.0% at each game’s highest-ranked turn against 48.8% observed native errors.

On the rebuilt D14 shortlists, this weighting found **151** native errors compared with **137** using listed errors alone and **149** counting all unlisted probability. It would need 1,005 calls if applied to every shortlisted turn in games with multiple options. We explored these rules after seeing the initial results. We then [froze the comparison and tested it on the January archive](january/README.md). The partial weight beat the listed-error rule again. The best weight remains open.

**History added little here.** The adjustment used four broad situations and eight games. Ratings helped ranking slightly. In the additional cohort, an empty profile using 1500 for both players changed 24 D10 choices and found 129 native errors against 130 using game ratings. At D14 it found 141 against 137.

**More search helped ranking more than selection.** Checking one omitted candidate among Maia's top three required 2,146 extra checks and raised native AUC by .036. In an exploratory four-turn version, checking the current leader took 196 probes. Only five selections changed, finding 136 native errors against 135 with unlisted mass left unchecked. Applying the listed-error rule to every reviewed turn found 131, one more than forecasting four.

## When to withhold judgment

Of 306 severe errors followed by a reply in the repeat-player test, 72 recovered to within 2.5 percentage points of the original evaluation or better after that reply. The native check found 88 of 358 under its own grades. The game cannot tell us which reply the player expected.

Across all 12 games per test account, 68 of 7,225 eligible listed moves showed a ten-point evaluation conflict or a newly visible forced mate against. Within those 68, D10 disagreed with a 300,000-node native search on the sound versus error boundary 11 times. Rechecking at D14 and using the reply score if the conflict persisted reduced that to two. D18 and native references differed three times.

The ten fixed rules selected 1,315 distinct turns in the additional games. At D14, five showed large conflicts and 23 more crossed the sound boundary after checking the reply. In those 28, D18 resolved 12 disagreements with the native reference and introduced one. D18 and trusting the reply each left six disagreements, although they disagreed with one another ten times. **Another 53 disagreements remained among 1,287 unflagged turns.** An unflagged grade still carries uncertainty.

## A day later can mean an older game

We replayed the scheduler using the recorded moves and replies as scripted inputs. Of 32 histories, 31 had a starting turn. In the remaining history, all eight games ended within three plies. All 31 could offer a different, older game at exactly 24 hours. Neither duplicate imports nor ordinary prompts left open qualified as fresh checks.

Only 12 histories had a matching game **starting at least a day later** among the four observed future games. Six had one at least a week later. The median gap from the last finish to game nine was 23 minutes. One two-ply game had a recorded duration of 20 hours and overlapped game nine. Matching on check, capture without check, or other cannot guarantee a new board or the same chess idea.

A learning test could independently randomize two choices. Use the fraction alone or add forecasts to select a turn. Then ask for a direct move or a reply prediction before revision. Keep practice time equal across groups. Track first decisions, revisions and unnecessary switches separately. After a delay, score first unaided moves on unseen positions, including cases where keeping the original idea is right. Count who returned and who had a qualifying opportunity.
