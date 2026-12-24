# Practice doesn't say there is a mistake

Every practice in the app told the Player there was something to find: "Find a better move than the one you played", Puzzles, a Review's key moments. No real game says that. We asked two things of public Lichess games before changing it.

- **Can the app tell, before the move, where a Player goes wrong?** Yes, with Maia-3 and the Engine together. **Danger** is the share of the moves that players of this rating make here which the Engine grades a Mistake or worse. On 509 games of players rated 800 to 2000 (9,727 moves, one in five a mistake), 65% of the tenth with the most danger were mistakes. The best simple rule from the Engine alone reached 32%, Maia-3 alone 32%. Nothing was fitted, and a first set of 105 games gave the same answer.
- **How much does being told help?** Less than we thought. In 1,331 positions that are also Lichess Puzzles, players under 2000 found the first move in their game 69% of the time. The Puzzle ratings predict between 65% and about 81% for the same players, depending on how puzzle and game ratings compare, which we couldn't measure.

So we decided:

1. **One new second chance in three is a position the Player held**: they played a sound move where danger is 0.35 or more. The question, the screen and the counts are the same for both. Its place among the others changes from day to day.
2. **Afterwards the app says what went right**: that the Player held it, how many players at their level don't, the move that catches most of them, and why it fails. It is the only place the app points at something the Player did well that others don't. *Since ADR 0027 a Review does too, once.*
3. **How many is said in words that were checked.** Where the estimate was 0.35 to 0.5, players went wrong 46% of the time ("nearly half"); from 0.5 to 0.7, 57% ("more than half"); above that, 75% ("about three in four"). *Measured again on more positions in ADR 0027: about a third, and about half from 0.5 on.*
4. **A held position answered well doesn't return.** Missed, it comes back like a mistake.
5. **The answer comes after a move, not instead of one.** `Show me` appears once the Player has tried. Any move will do, so giving up costs one move.
6. **Without Maia-3 on the desktop there are none**, and Second chances asks about mistakes only, in the same words.

Before one game's Review the Player still gets only that game's mistakes: the offer there says how many there are.

## Considered options

- **Quiet positions picked at random.** Easy to tell from mistakes, and practice in nothing.
- **Correct the mistake rate for difficulty**, to see progress sooner. It needs as many games as the plain rate to tell two strengths apart (58 against 61), and twice as many with Maia-3 set to the Player's own rating. Stronger players also get into easier positions, and that should count.
- **Warn before a dangerous move in an Engine Game** ("slow down here"). It only helps if slowing down helps, and mostly it doesn't. On turns with a danger of 0.35 or more, at equal difficulty and time left, players who took four times their usual time went wrong 2.9 points less often (95% range: 6.9 less to 0.6 more). Above 0.5 it was 6.8 points, nearly all from moves played very fast, or about one mistake in 35 avoided. Such games can't show cause: people also think longer when in trouble. What is left is telling the Player that something is there, which does their looking for them.

## Consequences

- That mixing held positions in makes anyone stronger is an assumption. The first try on one is an honest look at the Player's own judgement. Each try records whether the position was held and which rules of practice were in force, so later comparisons are fair.
- For `Show me` we lean on a trial of about 200 chess club students, of which we read only summaries: help on request gave less than half the gain of help the system timed (30% against 64% over twelve weeks).
- From the board alone, a model tells held positions from mistakes a little better than chance (0.63, where 0.5 is a coin toss). A Player who tries to guess will sometimes be right.
- The scan takes about a tenth longer. Games looked through before are looked through once more.
