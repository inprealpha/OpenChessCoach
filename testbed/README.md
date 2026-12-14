# When one extra move is worth asking for

**Use a completed game to find a nearby decision that is still genuinely open for this player.** In a replay of February 2013 games, one selective question improved prediction of a player's first move against a third variation. It also helped choose between moves that passed two engine checks. The archive does not establish that anyone learned or won more games.

Archive counts refer to Lichess accounts. Shared accounts, multiple accounts and automated play cannot be ruled out.

## Try the decision

In a completed game White played **1.d4 d5 2.c4 dxc4 3.e3**. Perhaps White likes a restrained center. Perhaps e3 was simply a way to recover the pawn. Show the board after **2...e6** without displaying the original answer, an evaluation bar or hints. Let White play any legal move.

If White chooses e3 again, a later position after **2...c6** becomes informative. The model's ranking changes while the engine evaluations remain close.

| White's choice after 2...c6 | Given the game | Given another e3 | Focused engine check |
|---|---:|---:|---:|
| 3.Nc3 | 38.1% | 23.9% | +0.24 |
| 3.e3 | 29.7% | 55.9% | +0.22 |

That gives a reason to **test the e3 setup first**. Play a natural reply such as 3...Nf6. Let the learner continue before offering feedback. A second e3 by itself says nothing about whether the player can finish developing.

Now consider **1.e4 c5 2.c3 d6 3.d4**. The alternative 2...Nc6 already predicts 3.d4 at 86.9%, so a preference question there can wait. If a second recorded game confirms d4, the forecast at **2...Nf6** would put 3.d4 first at 58.7%. Reject it as advice. The knight attacks e4, and 3.d4 Nxe4 leaves White worse. A focused search gave −0.77 for 3.d4 and +0.26 for 3.e5. Here the useful practice board is the one where the habit needs to change.

These are hypothetical answers on legal boards. [Play the three questions](Questions.pgn), [open the annotated lines](Worked-lines.pgn), or [run the offline calculation](REPLAY.md).

## The rule tested

1. Work only in post-game review or private practice. Reopen a completed game. Stop just before an opponent move. Consider the same exact opening sequence and the same side to move. Reuse an unprompted answer already present in the game history.
2. Generate the most probable different opponent move among Maia's top five, excluding checks and moves below 5% probability. Skip the question if no alternative qualifies. Keep the answer free of hints.
3. On the new board, raise each legal Maia probability to the power 5/6. Multiply by three for each matching move already observed at this opening, then normalize. Use at most two observations from different opponent replies. Match exact origin and destination squares, including promotion.
4. **Ask if the highest forecast is at most 50%.** Otherwise save the interaction. When asking, accept any legal move. Store the uncued answer and whether any help was shown.
5. On another variation, let Stockfish screen moves before ranking them. In the study, each eligible move had to be within 0.35 pawns of the best and at least −0.75 from the player's side in both searches. With fewer than two defensible options, there is no preference decision to make. For a simple shortlist, try the latest eligible answer, then the earlier eligible answer, then the highest-ranked eligible Maia move.
6. Test the next turn against a plausible reply and check the strongest defense. Withhold endorsement of a plan the player has not demonstrated. Never count on the opponent missing a refutation.

For a single known board, ask for the move directly. The extra question is useful when choosing what to test next or preparing for several future replies. A language model can explain one verified change after play, such as the new attack on e4. Move legality, the forecast, the decision to ask and the engine check all work without a language-model call.

## What changed on new games

The rule was fixed in January data and tested on the following month. The main February group excluded accounts used in January's analysis. From one game A, generate a question before seeing any later reply. In **1,182 of 3,080** eligible cases, that exact alternative was the next distinct opponent move B. These supported cases involved 606 accounts. Treat the player's actual move against B as the answer. Then predict their first move against a third distinct alternative C.

| Information used to predict C | Extra answers used | Top choice matched | Log loss in bits ↓ |
|---|---:|---:|---:|
| Population Maia | 0 | 41.29% | 2.511 |
| Original game A | 0 | 44.67% | 2.363 |
| New answer B alone | 1,182 | 44.92% | 2.354 |
| A plus a uniformly selected subset of B answers, in expectation | 708 | 46.55% | 2.324 |
| **A plus B when uncertain** | **708** | **47.55%** | **2.293** |
| A plus every B answer | 1,182 | 47.80% | 2.297 |

The selective rule matched 562 moves, versus 528 from the original game alone and 565 with every extra answer. Its gain over equal-budget random asking was **1.00 percentage point**, with a 95% interval of 0.18 to 1.78 points from resampling accounts. It saved 0.0305 bits of log loss, with an interval of 0.0139 to 0.0465. Asking every time and asking selectively were close on these data. The study was not an equivalence trial.

Of the 1,182 cases, 592 across 410 accounts were nearly even, with no check and at least two moves that passed both engine screens. Ranking those moves matched the recorded choice in **43.24%** with selective questions, **40.37%** from A alone and **38.18%** with population Maia. The improvement over A was 2.87 points, with an interval of 1.37 to 4.48. All 592 boards count, including cases where the person chose outside the screen.

### Which move should the coach test first?

An exploratory check supports trying a simpler shortlist. Reuse the most recent answer that passes both engine screens on the new board, with screened Maia as the fallback. With just the original game, this matched **40.71%** of the 592 choices. With the same selective question rule it matched **43.75%**, a gain of 3.04 points with an interval of 0.85 to 5.15. There was no clear advantage to ranking with the full probability formula.

Matching the player's move did not reliably predict a better next turn or more wins. In 672 eligible starts at the question board with another turn available, 22 recorded moves on that next turn gave up at least a pawn of evaluation in both checks. Test what the learner actually does after a reply.

### Would another look at the original board do as well?

An exploratory comparison found 433 cases from 293 accounts where both a new answer at B and a repeated encounter with A occurred before C. Using A and B predicted C correctly in **48.73%**, versus **44.57%** with A and the latest repeat of A. The difference was 4.16 points, with an interval of 0.94 to 7.42. In 314 cases the two answers on the original board were identical. The different reply helped distinguish a stable preference from a response specific to the first board.

## Why this could matter in play

In a separate exposure check, 1,336 accounts had at least 30 February blitz or classical games. Use the first ten games only. Look for a recurring opening sequence seen at least twice and an unseen, plausible opponent alternative. Where several are available, rank by past appearances times the alternative's Maia probability. This produced one practice candidate for 1,054 accounts.

In their next twenty games, 506 accounts encountered that exact alternative. Another unfamiliar reply at the same starting point occurred for 476 accounts, including 334 who encountered a different new reply first. Some accounts saw both. The most recent exact game variation returned for 465 accounts.

Those counts also limit the claim. Across 21,080 games counted from the selected accounts’ perspectives, the generated reply appeared **910 times, or 4.32%**. A different previously unseen reply appeared 823 times. An illustrative ten-point win gain confined to the one rehearsed reply would amount to about **0.43 percentage points** across all games. A single line has limited reach.

### Did the screened choices already win more?

The historical comparison was inconclusive. In 215 matched pairs of February games at the same position, with similar ratings and the same speed category, the screened side won 88 games. The side choosing a plausible move that the engine rated at least a pawn worse won 90. The difference was −0.93 percentage points, with an interval from −10.23 to +8.37. A smaller same-account check also had a wide interval. This is one reason to treat the engine screen as a limit on advice and measure learning separately.

A more direct practice target appeared on the other side of the board. In 688 cases where an opponent's natural inaccuracy left an advantage of at least 0.75 pawns, 197 actual replies immediately surrendered at least 0.75 pawns relative to the best move. Practice recognizing those chances from sound positions. A [four-route example](TRANSPOSE.md) shows why preserving the real move history can matter even when the final board looks identical.

## What would establish a coaching effect

Use closed games only. Randomize players within rating and time-control groups to the selective practice or an equally long review of their original choice. Collect the first unaided decision and one further move on an unseen variation after a delay. Keep this transfer test separate from the boards used for instruction.

For a claim about winning, count actual wins in a fixed follow-up window across all assigned players. Track losses, draws, opponent strength, activity and large engine deficits alongside wins. Report the frequency with which trained positions actually occurred. Choosing a different opening can be part of the effect, so selecting only games that reached the trained board would bias the comparison. Plan sample size from observed exposure and variation across players.

The archive contains naturally played games. No one in this study was assigned an exercise. The supported subset favors recurring openings, and an answer during private review may differ from a timed answer against a real opponent. The study concerns early opening choices in 2013. Transfer to later positions, other eras and actual learning remains open.

[Design, controls and limitations](METHODS.md) · [February analysis plan](replication-plan.md) · [Replay instructions, sources and license](REPLAY.md)
