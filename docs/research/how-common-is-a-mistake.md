# How common is a mistake?

A one-off measurement, 23 December 2026, before the app said how many players at the Player's level go wrong too (#305). Scripts and results are kept outside the repository, with the project's evidence (`how-common`). The bars were written down before looking.

## The question

Maia-3 says which moves players of a rating are likely to make, and the Engine which of those are Mistakes or Blunders. Together they give an **estimate**: the share that goes wrong. Second chances already used it for held positions. Here it stands beside a mistake the Player made, and that is a trap: positions where somebody went wrong are harder than their estimate says, so an estimate that is right on average can be wrong there.

So the test takes positions that several players of one rating reached, picks a player who went wrong, and counts **the others**.

## Data

- Lichess open database, November 2026: 9.9 million games read, 2.6 million kept (blitz, rapid and classical, both players in one group: 800 to 1000, 1100 to 1300, 1400 to 1600 or 1700 to 1900).
- 1,549 positions that 40 players or more of a group reached, from move 6 on, and 15,058 that a few did, up to 39, between moves 11 and 21.
- Every move played and every likely move judged by Stockfish 16 at depth 12, with the app's own thresholds. Maia-3 at the middle of the group.
- Split in two halves by a hash. The straight line was fitted on one (2,208 positions with a mistake); everything below is the other (2,127).

## Next to somebody who went wrong

| The app would say | Estimate | The others went wrong | Positions |
| --- | --- | --- | --- |
| nothing (1 in 10) | 0.04 | 7% (5 to 10) | 820 |
| nothing (2 in 10) | 0.17 | 22% (17 to 27) | 365 |
| nothing (3 in 10) | 0.29 | 27% (22 to 32) | 292 |
| nothing (4 in 10) | 0.40 | 38% (31 to 45) | 175 |
| About half | 0.52 | 50% (43 to 57) | 138 |
| About 6 in 10 | 0.64 | 58% (51 to 65) | 135 |
| About 7 in 10 | 0.75 | 71% (64 to 76) | 101 |
| At least 8 in 10 | 0.88 to 0.98 | 88% and 95% (83 to 98) | 101 |

The line is `0.05 + 0.85 × estimate`. Where the app speaks, by rating group: 800 to 1000, 61% said and 57% real (44 to 69, only 56 positions); 1100 to 1300, 67% and 71%; 1400 to 1600, 67% and 67%; 1700 to 1900, 68% and 70%. Before move 11, 64% and 68%; after it, 66% and 68%.

On whole games it speaks at 28% of the mistakes, about one a game.

**Later in the game** no two players share a position, so the others can't be counted. What can be checked is whether the plain estimate holds as well as it does early, in the 9,902 positions of 520 whole games behind held positions. It does. Where the estimate was 0.47 or more, the player went wrong this often:

| Moves | Estimate | Went wrong | Positions |
| --- | --- | --- | --- |
| 6 to 10 | 0.68 | 54% | 168 |
| 11 to 20 | 0.69 | 62% | 393 |
| 21 to 30 | 0.72 | 62% | 242 |
| from 31 | 0.69 | 70% | 122 |

## Again, on positions nobody had looked at

The same day, everything above was fixed and tested once more on fresh positions, with the app's own function doing the estimating: 16,436 more from November and 51,824 from October 2026 (41 million games read), 2 to 39 players each, from move 11. In 4,868 of them the estimate was 0.4 or more and the game not decided.

| The app says | Estimate | The others went wrong | Positions |
| --- | --- | --- | --- |
| nothing (0.4 to 0.47) | 0.43 | 50% (46 to 53) | 727 |
| About half | 0.53 | 52% (49 to 55) | 967 |
| About 6 in 10 | 0.65 | 62% (59 to 65) | 786 |
| About 7 in 10 | 0.76 | 72% (68 to 74) | 603 |
| At least 8 in 10 | 0.92 | 85% (82 to 87) | 640 |

By rating group, where 65% was said: 67% at 800 to 1000, 67% at 1100 to 1300, 70% at 1400 to 1600 and 63% at 1700 to 1900.

## Next to somebody who held

The first words for held positions came from 509 games and were too high. A first try at better ones, "About 7 in 10" for the highest estimates, came from 105 positions and didn't survive the fresh ones either. On those, next to a player who made a move graded Best or Good:

| Estimate | Was said | The others went wrong | Positions | Says now |
| --- | --- | --- | --- | --- |
| 0.4 to 0.5 | Nearly half | 36% (33 to 38) | 1,084 | About a third |
| 0.5 to 0.7 | More than half | 46% (43 to 48) | 1,241 | About half |
| 0.7 and more | About three in four | 56% (52 to 60) | 605 | About half |

Above 0.7 it stays between 55 and 56%, up to the very top. That somebody held there is a sign that the estimate was wrong. From 0.35 to 0.4 only the first batches can say: 34% (30 to 37) from 0.35 to 0.5.

**Where a Review says it.** A Review names one such move, the hardest with an estimate of 0.5 or more. The rules it had to pass were fixed first:

- **Is "about half" true there?** Yes: 53% of the others went wrong (50 to 56, 1,468 of the fresh positions). By rating group: 54, 59, 50 and 47%. Those are the ones the app speaks at: its quick look has to call the played move sound as well, and its full search has to confirm the usual mistake. Without these two checks it was 49%.
- **How often:** 33% of games have one (1,000 whole games, one player each), 0.44 such moves a game. The rule was at least 0.5 a game. The estimate alone passed it, with 0.62; the two checks leave out three in ten. They stay, because what is left is truer.
- **Is it the harder move?** Opus 5.6 saw that move and another sound move of the same player from the same game, in random order, and wasn't told which was which. It called the named one harder in 43 of 60 pairs (72%, 60 to 83), and in 29 of the 44 that pass the two checks (66%).
- **Would the Engine alone do?** No. Speaking equally often, it would name moves that 4% of the others miss, by the gap to the second best move, or 21%, by a model fitted on what the board and the Engine show. The estimate's are missed by 50 to 58%.

## Once more, on both sites (30 December 2026)

Fresh games: 9.8 million from Lichess, September 2026, and 274,451 rated rapid and blitz games from the months of 4,646 chess.com players from June 2026 on, with ratings converted as the app does. The app's own quick look graded the moves. Marks were written first.

| The app says, beside the Player's mistake | Others went wrong, Lichess | chess.com |
| --- | --- | --- |
| About half | 58% (50 to 66) | 59% (48 to 68) |
| About 6 in 10 | 61% (52 to 69) | 69% (60 to 77) |
| About 7 in 10 | 72% (64 to 78) | 77% (68 to 85) |
| At least 8 in 10 | 91% (86 to 95) | 86% (79 to 91) |

Beside a move the Player got right, "about half" was 51% (Lichess) and 56% (chess.com), and more at the very top: from an estimate of 0.7 on, 72% and 75% this time and 56% the time before, on four times as many positions. "About a third" was 37% and 31%. The wrong move the app names was the commonest one in 77 of 100 positions where five or more went wrong, and was a good half of all the wrong moves.

**What the Coach says people play** ("most people here" from a share of 0.5, "many people here" from 0.3) is right as it is, also beside a mistake and as the answer to one: a move said to be played by 52 in 100 was played by 51 (Lichess) and 53 (chess.com), one said to be played by 85, by 85 and 83. 8,000 positions of each site, one a game.

## In somebody else's position

With other people's positions the app said "About half" from 0.5 on, as beside a move the Player got right. But nobody is known to have got it right there. On 896 positions from both sites, picked as `new-positions.ts` picks, 68% (63 to 73) went wrong. No number fits all: from 0.42 to 0.65, 61% did below 1300 and 36% above. So the words are "Some", "Many" from 0.42 and "More than half" from 0.65. They were chosen there and checked on 397 others:

| The app says | Estimate | Went wrong | Below 1300 | From 1300 |
| --- | --- | --- | --- | --- |
| Some | under 0.42 | 24% (19 to 31) | 28% | 20% |
| Many | 0.42 to 0.65 | 61% (51 to 70) | 59% | 66% |
| More than half | from 0.65 | 84% (77 to 91) | 81% | 88% |

"Many" was to stay between 30 and 65%: from 1300 on it was 66%, on 32 positions, where the first 92 gave 36%. That is why it is no number.

Where the app says that there is no trap and that players "usually play a move that works", 97 in 100 did.

## The words

A small language model answered as six made-up players (among them one coming back at 58 and easily discouraged, a 14-year-old who hates being talked down to, a parent about to give up), each reading different sentences beside a mistake. This is weak evidence, enough to choose between wordings and no more. "About 7 in 10 players at your level go wrong here too" upset almost nobody. Every version of "few players miss this" stung the discouraged ones.

## The app's own numbers

The measurement judged moves with its own Engine. So the app's own function (`howCommon`), with the desktop's Engine at depth 14 and its quick look for the other moves, ran on the 922 mistakes of the test half that came from the second batch. It calls 664 of them mistakes itself. On those it speaks, or not, as the measurement does 95 times in 100, and where both speak they say the same words 87 times in 100. What the app said held:

| The app says | The others went wrong | Positions |
| --- | --- | --- |
| nothing | 25% (21 to 28) | 542 |
| About half | 50% (40 to 58) | 44 |
| About 6 in 10 | 67% (56 to 76) | 29 |
| About 7 in 10 | 73% (62 to 82) | 28 |
| At least 8 in 10 | 82% (73 to 90) | 21 |

The desktop has graded at depth 16 since, with several Engines of one thread each. The estimate rests on the quick look, which is still depth 10 on one thread: worked out again on 2,400 of the positions, it is the same on every one.

It takes 50 ms in the middle of the range, a quarter of a second for 95 in 100 and half a second at most, on one core. It runs beside the searches for the reason, which take longer, so a mistake opens as fast as before.

## Limits

- Mostly Lichess blitz ratings, and only players of about the same rating against each other. Other time controls were kept but not told apart.
- Positions several people reach are more usual than the ones a game ends up in. From move 11 on, each position here was reached by a few players only, which is why the ranges are wide.
- Nobody who uses the app has been asked.
