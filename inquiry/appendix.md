# Can a coach invent a better question?

Give the language model one unusual job. When a player's explanation suggests something the tutor cannot measure, let it propose a new observation and a way to teach around it. Keep the proposal only if a cheap verifier can grade it. Keep using the lesson only while the player wants it and a fair comparison supports it.

This is an executable design experiment. The chess positions are legal. The personal remark, teaching proposal and simulated players are illustrative. No model provider was called and no human learning was measured.

## A move you play backwards

Imagine someone saying, “I read the move out loud. Knight to d5. That didn't threaten anything.”

A coach could ask whether the player misses an attack specifically when the last move uncovered it. A puzzle tagged “discovered attack” cannot answer that question. Here are two ways to reach the same board from the starting position.

```text
1.b4 g6  2.e3 Bg7  3.a4 e6  4.h3 a5  5.d3 Nf6  6.g3 Nd5
1.b4 g6  2.e3 Bg7  3.a4 e6  4.h3 a5  5.d3 Ne7  6.g3 Nd5
```

Same position, same side to move, same knight landing on d5. Only the knight on f6 had blocked the bishop on g7 from attacking the rook on a1. A policy seeing just the final board must give both histories the same prediction.

**Director's cut.** “You can rewind their knight once. Put it on f6 or e7 so the attack on your rook was hidden. Or call ‘neither’.” The player drags it to f6, draws g7–a1, watches the move play forward and chooses between Ra2 and bxa5.

The drill scores material through Black’s next move. After 7.bxa5 Bxa1 White is down four points with no immediate recapture. After 7.Ra2 Black can take at most a pawn immediately. A scored line in this little game makes no claim about the best move in unrestricted play.

For a diagnostic, show just one randomly chosen history per fresh position and ask for the move without a hint. Different results would show sensitivity to the preceding frame. Exposure time, attention and prior occupancy are competing explanations. The result cannot identify a mental process.

## What the agent gets to change

1. **Propose.** Use an optional private remark and a few locally selected decisions. Name a rival explanation, a pattern that would count against the proposal and the least expensive plausible lesson. The local rating model can prioritize tempting options. Its probabilities say nothing directly about this player's thinking.
2. **Compile.** In [recipe.json](recipe.json), two stationary pieces are bound to variables. One attacks the other now, did not attack it before, and the arriving knight does not itself attack the victim. The interaction projects the matching origin, then the line, then asks for a move. The same primitives can instead ask which piece is threatened and have the player trace backwards to the empty square. A fixed interpreter checks the answer. No agent code executes.
3. **Try to cheat.** On danger-only items “always retreat” scores 100%. Introduce clips where the line opens onto a pawn and neither proposed origin concealed an attack on a major piece. Now taking can be right. A second shortcut, “retreat if the offered piece is a queen”, still scored 54/80 on the first transfer bank. Matching the retreating piece, whether a pawn captures, and side to move jointly across labels brought it to 40/80. Other shortcuts may remain.
4. **Test and retire.** Compare the game against “check the square they left” followed by the move. Both receive feedback. Test a week later without replay controls on two unfamiliar boards, one danger and one safe opportunity. Require both decisions to be right. Giving up every opportunity cannot win. The student can skip, veto or delete a lesson at any time.

The specimen was hand-authored. The specialized legal search is ordinary code. Once the feature exists, two pairs of counters can maintain the history-specific success rates. I would budget one private model call when the library lacks a way to test a player's remark, and one revision after a concrete failure. Lesson delivery, grading and scheduling need none.

To test whether the model adds value, give the same tools and turn budget to a fixed library, an agent with the actual remark and an agent with a shuffled remark. Compare validated new lessons, minutes asked of the player and delayed outcomes. If shuffling makes no difference, the remark has earned no role.

## A design that failed its own test

The [simulation](year.py) gives an unusually generous budget to one idea. Forty lessons over 52 weeks are assigned evenly at random. Training uses diagonal attacks. The next week's checks use ranks and files. A missed check yields no recorded success and is tracked separately. The choice concerns repeat use of the lesson. It cannot establish durable improvement or a rating gain.

An earlier design required a convincing history effect on 80 extra decisions before trying the lesson. Across 5,000 synthetic years per condition, the fraction selecting the game was as follows.

| Assumed learner | Require history effect | Compare lessons directly |
|---|---:|---:|
| Large benefit on dangerous boards | 67.62% | 71.46% |
| Same benefit, no sensitivity to history | 3.20% | 71.46% |
| Modest benefit | 7.38% | 8.04% |
| History effect, no lesson benefit | 1.88% | 2.02% |
| Overreacts and misses safe captures | 0.44% | 0.48% |
| Benefit reverses halfway through | 9.44% | 10.04% |
| First game improves all later danger decisions | 4.98% | 5.32% |

**A good lesson can survive a bad theory.** Make the diagnostic optional when its answer would change the next lesson. Direct comparison still misses most modest effects and can be late to notice a reversal.

The final row is different. A lesson that makes itself unnecessary can succeed as teaching and still be a poor choice for repeated delivery. Let the player graduate. Watch ordinary games for signs that the habit is slipping before offering a refresher.

In the default run every practice response was correct. The game still retired after 16/20 delayed pairs versus 12/20 for the brief cue. In another run the direct comparison selected the game at 14/20 versus 6/20, although the preliminary history test would have excluded that player.

The first run's proposed local summary was 83 bytes of version, decision and counts. No player quote, game or board was in it. It remains sensitive. A live tutor would separately need the pending assignment until scoring and a way to avoid repeats. A hosted model would change the privacy boundary even if names were removed.

[Reproduction notes, assumptions and limits](README.md) · [Klasnja et al. on randomized decisions and proximal outcomes](https://pmc.ncbi.nlm.nih.gov/articles/PMC4732571/)
