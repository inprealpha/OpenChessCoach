# What can a Player's games say about them?

A one-off measurement, 23 December 2026, before building Play questions (#248). Scripts and results are kept outside the repository, with the project's evidence (`learns-its-player`).

## How far players really differ

Lichess database, July to October 2014, both players rated, slower than bullet for the moves and any speed for results. A player's games are split in two halves by turn. What the halves share is the true difference between players; the rest is luck.

**Results**: 10,788 players with 150 games or more, 7.1 million of their games. The score is compared with what the ratings predict, `1 / (1 + 10^(-(0.845 × difference ± 10.7) / 400))`, White's first move being the 10.7.

| | True spread (one standard deviation, points in 100 games) |
| --- | --- |
| With Black | 2.1 |
| Within an hour of a loss | 1.6 |
| From the sixth game of a sitting on | 1.8 |
| By time of day | 1.5 to 2.0 |
| By opening | 2.0 to 2.2 |
| Against players 100 or more above | 3.1 |
| In games past move 40 | 9.2 |

A single game's score varies by 45 points around what the ratings predict, so 100 games on each side leave a gap of 6 points by luck alone.

**Moves**: 9.2 million decisions of 925 players, from the evaluations Lichess stored. A mistake gives up 0.2 of winning chances or more. "How many times as often" is on a log scale.

| | True spread | Luck, against a coin toss per mistake |
| --- | --- | --- |
| In the first 10 moves | 0.31 | 1.27 |
| In the middlegame | 0.16 | 1.62 |
| In endgames (30 points of material or less) | 0.10 | 1.53 |
| While clearly worse (below −0.35) | 0.20 | 1.20 |
| Right after a mistake of one's own | 0.12 | 1 |
| Right after the opponent's mistake | 0.15 | 1 |
| Leaving something to be taken, as a share of all moves (4,251 players, 470,000 games) | 0.235 | 1.24 |
| Points from won games (winning chance 0.7 or more) | 8.1 in 100 games | |

## What is typical, by this app's Engine

The Engine's quick look (depth 10) isn't Lichess's analysis: over the same 313 games it saw less than half as many mistakes per move in endgames and in worse positions, because it counts more lost positions as still open. So what is typical was fitted on 1,994 games spread evenly from 1000 to 2200, both players in the same band of 200, looked through by the app itself, counting moves while the winning chance was between −0.7 and 0.7.

| | At 1500 (log) | Per 100 points |
| --- | --- | --- |
| In the first 10 moves | −0.926 ± 0.036 | −0.103 |
| In the middlegame | 0.757 ± 0.028 | 0.036 |
| In endgames | −0.116 ± 0.034 | 0.028 |
| While clearly worse | −0.425 ± 0.041 | 0.044 |
| Right after a mistake of one's own | 0.871 ± 0.029 | 0.028 |
| Right after the opponent's mistake, against quiet moves | 1.506 ± 0.022 | 0.060 |
| Leaving something to be taken, share of moves (measured again, below) | −3.290 | −0.094 above 1000, −0.173 below |
| Points from won games | 0.803 | 0.020 |

Leaving something to be taken was measured again the same day, on 1,630 games of November 2026 from 400 to 2200 (`low-ratings.md`). The first numbers, −3.280 and −0.155, came from games of 2014 and were off by more than a fifth both above 1800 and around 1000. The other rows held, but for the first 10 moves above 1400: see the last section.

## Do the answers hold?

The rule was given a player's first 100 games, then all their later ones, each with what is typical for the evaluations used (Lichess's).

- **Questions about results** (400 players, seven questions): Black, after a loss, late in a sitting, time of day, openings and stronger opponents were never answered with a difference, by the first 100 games or by the later ones. Long games were, for 54 players.
- **Won games, the first 10 moves and long games** (400 players): 268 answers named a difference. The later games said the same in 117, "too early" in 100, no difference that matters in 47, and the opposite in 4.
- **Leaving something to be taken** (636 players): 153 answers named a difference. The later games said the same in 100, "too early" in 25, no difference in 28, and the opposite in none. After only 20 games (1,643 players), 154 answers named one; 2 were reversed.

## Would something cleverer do better?

322 questions about results of real players, answered from their earlier games and scored against their later ones (mean squared error in points, × 10,000; lower is better).

| | Error |
| --- | --- |
| The plain counts | 155.9 |
| Haiku, given the counts and what was expected | 36.6 |
| Sonnet, the same | 33.5 |
| Assuming no difference | 25.7 |
| **Counting from what is typical (what the app does)** | **23.6** |

## Which questions have an answer?

24 December 2026: 109 people picked at random (59 from Lichess, 50 from chess.com), rated 800 to 2000, their newest 40 and 100 games through the app's own Engine and answers. In 100 people, how many hear of a difference, and how many hear "Too early to say":

| | A difference, 40 games | 100 games | Too early, 40 games | 100 games |
| --- | --- | --- | --- | --- |
| Leaving pieces to be taken | 28 | 37 | 39 | 25 |
| The first 10 moves | 13 | 35 | 86 | 38 |
| Won games | 17 | 27 | 83 | 68 |
| Long games | 4 | 19 | 84 | 80 |
| When mistakes happen | 5 | 11 | 0 | 0 |
| The opponent's mistakes | 1 | 4 | 24 | 24 |
| While clearly worse | 1 | 2 | 80 | 53 |
| After a mistake | 0 | 1 | 3 | 12 |
| Endgames, Black, after a loss, late in a sitting, time of day, openings, stronger players | 0 | 0 | 0 | 0 |

The first four stayed. "When mistakes happen" named the first 10 moves in 11 of its 12 cases, which the question about those moves says too. The tables above keep what was measured for the others.

## Measure again

When the Engine, its quick depth or the Mistake threshold changes: run `EngineService.sweep` and `turnsIn` over about 2,000 rated games spread over the ratings, and fit the first ten moves against the rest with the rating as a slope. Expect about 10 minutes on four cores.

## Chances found and missed, and positions that come back

27 December 2026: 28 Lichess players rated 640 to 2070 with 300 to 900 rated games, their first 400 each, 10,382 games in all, looked through at the app's quick depth by Stockfish 17.1. An idea such as a knight fork is named as `ideas.ts` names it: against the labels of 15,000 Lichess puzzles, 89% of knight forks, 91% of other forks, 94% of discovered attacks and 84% of skewers get that name.

| | Chances in 100 games | Missed | At 1500 (log of the odds) | Per 100 points | True spread | Luck, against a coin toss |
| --- | --- | --- | --- | --- | --- | --- |
| A piece simply left to take | 145 | 11% | −2.50 | −0.133 | 0.25 | 1.12 |
| Mate in one or two (counted again, below) | 46 | 36% | −1.171, the same from 1400 up | −0.146 | 0.24 | 1.36 |
| Knight forks | 4 | 30% | −0.94 | −0.029 | 0.46 | 1.06 |
| Other forks | 7 | 36% | −0.85 | −0.088 | 0.31 | 1.08 |
| Skewers | 2 | 32% | −0.75 | −0.043 | 0.36 | 1.07 |
| Discovered attacks | 2 | 48% | −0.10 | −0.043 | 0.36 | 1.07 |

- **Forks are too rare for a verdict.** A run such as "missed three, then found five" is as common when the same player's chances are put in a random order. So a run isn't said to mean anything. The Player Profile names knight forks only where luck gives it less than 1 time in 50: against players of the same strength, or the newer half of the chances against the older. By simulation, with 12 chances, about 1 in 100 typical players hears of a weakness and 1 in 300 of a change; of those who find only 3 in 10, 7 in 10 hear of it, and of those who went from 2 in 10 to 9 in 10, 4 in 10.
- **The same position is another matter.** Every one of the 28 had 4 to 36 positions in the first 20 moves where they went wrong twice or more. After going wrong in two of the last three, they were right the next time in 44% (481 tries). After two or more wrong and then three right in a row, they were right in 79% (89 tries); in a random order that happens half as often, and then 63% are right. So "you keep going wrong here" and "you got over this" are said about positions only.

**Mates, counted again the same day.** At first any mate left on the board counted as found, however far off, and 20% were missed. But after 740 of the 4,751 chances in these games the mate took more than two moves: the Player had walked past the quick one. Now the move played has to mate within two itself. Whether it did was worked out exactly, without an Engine, here and in 1,628 more chances from 1,759 rated games of November 2026, each player once, from 400 to 2200. The app's own count agreed with the exact one in 1,627 of those. The two sets agree by rating from 600 on, and the numbers above are fitted on both:

| | Missed, the 28 players | Missed, the 1,759 games |
| --- | --- | --- |
| 600 to 799 | 50% | 53% |
| 800 to 999 | 40% | 39% |
| 1000 to 1199 | 37% | 38% |
| 1200 to 1399 | 28% | 30% |
| 1400 to 1599 | 27% | 30% |
| 1600 and up | 23% (401) | 33% (292) |

## Is it true of players nobody had measured?

27 December 2026: 12 other Lichess players rated 736 to 2001, their newest 300 games each, through the app's own code with Stockfish 17.1, which calls about a fifth more moves mistakes than the app's smaller Engine. What it says after some games was held against the same player's later ones.

| After | Weak or good at something | The later games lean the same way | "You keep going wrong here" | Wrong again the next time |
| --- | --- | --- | --- | --- |
| 10 games | 1 | 1 of 1 | 0 | |
| 50 games | 12 | 11 of 12 | 8 | 4 of 5 |
| 100 games | 15 | 14 of 15 | 25 | 11 of 16 |
| 200 games | 24 | 23 of 24 | 51 | 11 of 20 |

No verdict turned into its opposite. After 10 games, 71 of 72 answers were "too early to say". Nearly nobody in this group got over a mistake early enough to follow it (one position, right all 48 times after), so that claim rests on the 89 tries above.

**What was wrong:** with the numbers used until then, all six players from 1391 up went wrong more in the first ten moves than "a player of your strength". So what is typical was measured again with the app's own Engine, on 1,803 games of 80 other people. The first ten moves came out at −0.710 ± 0.066, and −0.039 ± 0.016 for each 100 points, and the app now uses that. At 1800, half as many mistakes again are normal as the old numbers said. Pieces left to be taken, free pieces, mates and forks held. Discovered attacks are missed more often than skewers, which had shared a row.

## Which rating to compare with

27 December 2026, three more Lichess players, their newest 300 games each in the running app. Two of them play rapid and have a blitz rating 300 and 540 points lower, which is the one Maia-3 is given. Held against it, one of them was told of three strengths they don't have: 2.6 pieces left to be taken in 40 moves beside a "typical" 5.3, where players rated as they were in these games leave 2.4. So the app takes the mean of what the Player was rated in the games it counts, which is also how the typical numbers were measured.

Of the pieces these three could simply take, 36%, 60% and 73% were pieces to take back after a trade, and those are hardly ever missed. The typical share holds them too, so the comparison is fair, but they are left out since (last section).

## One player, week after week

27 December 2026: 20 Lichess players through one year each, ten who climbed 190 points or more and ten who ended within 60 of where they began, 11,423 rated games. What the app says was worked out after every 25 games, with only the games up to then.

**A strength came and went.** 60 times one was no longer said, and 26 of those times it was back within 100 games. Now an answer has to be surer before it is said, 75% instead of 70%, and then stays until it is a coin toss: 30 times, and 4 back. The numbers were chosen on 13 of the players. On the other seven it was 4 of 16 before and 1 of 13 after.

**It never said that somebody got better.** Others of the same rating get better too, so a player who went from 1210 to 1862 stayed "like other players". So their newest 150 games are held against the oldest 150 of their last 1,000 that were looked through. It is said from 2.5 times luck's usual reach, and until 1.5.

| | Hear of a change in the year |
| --- | --- |
| The ten who climbed | 5 |
| The ten who stayed | 0 |
| The same games in a random order | 1 in 10 |

Six of the seven changes were for the better. Where 40 games or more came after the first time it was said, they held in all five. Only pieces left to be taken and the first ten moves change enough for this. Free pieces, mates and won games come up too seldom.

**"You got over this" is rare.** It showed on 3% of visits, for 2 of the 20, as hardly any position comes back often enough. Going back further than 300 games didn't change that. Since 30 December 2026 it takes more than three right in a row: shuffling the order of each player's own right and wrong moves in a position gave 35 of the 47 "got over" of 123 players. It is now said only where all the wrong ones would come first at most 1 time in 20 by chance: 20 positions, 7 of them by chance, and right the next time in 28 of 35.

## Measured again on 3,518 players

27 December 2026: 1,759 rated blitz and rapid games of November 2026, 200 for each 200 points from 400 to 2200 (159 for the lowest), both sides counted and nobody twice, through the app's own Engine.

- **A piece to take back isn't one that was left.** Of 5,224 pieces to take, 3,104 finished a trade, and 4% of those were missed; of the others 23%. So trades are left out: −1.60 ± 0.08 at 1500, and −0.10 ± 0.01 per 100 points. A piece that was given for a pawn still counts.
- **The first ten moves** came out at −1.00 ± 0.04 and −0.116 ± 0.008, close to the first measurement (−0.926 and −0.103), and not at the −0.71 and −0.039 of the one before this. That one had 287 games from above 1600, by 19 people, and made 7 of the first 11 players here good at them at some time and none weak. The app uses −0.97 and −0.11.
- **Mates** in one or two, where any later mate counts as found: −1.52 ± 0.09 and −0.09 ± 0.01. With the rule of “Mates, counted again” above, these games gave the second column of its table.
- Pieces left to be taken (1.00 times the typical share) and won games (81.4 in 100 against 81.6) held.

## The clock

27 December 2026, the first hours of November 2026 on Lichess, blitz to classical, players from 600 to 2200.

- **Losses on time**, games people left not counted (880,000 decided games on Lichess): 4 to 6 in 100 losses in rapid from 600 to 1800, 8 above; about 20 in 100 in blitz. On chess.com, of 28 players picked at random, 4 in rapid and 23 in blitz. In bullet about half, counted earlier and with the games people left.
- **Leaving isn't running out of time.** Of the 18,900 games of 10 minutes that Lichess calls "Time forfeit", 57% of the losers had less than a tenth of their time left at their last move, 2% a tenth to a fifth, and the others anything up to all of it. Lichess's own answer for 600 of them: with more than a fifth left it says for 80% that the player had left the game, with less for 1%. So the app takes a clock that ran down from more than a fifth for a game somebody left. Before, rapid was said to have 1 in 10 losses on time. How much players differ stays the same without those games.
- **Time left in the other losses** (22,600): the middle one had 59 to 67% left in rapid, 44 to 47% in blitz.
- **Moves within 3 seconds, with 5 minutes or more left** (about 25,000 rapid and classical games seen from one side, 87,000 mistakes): 29 to 37% of all moves in rapid and 19 to 21% of mistakes; in classical 21 to 24% and 11 to 19%. So quick moves go wrong less often than others, as they are the easy ones. That is why both numbers are said, and why the app never tells anybody to slow down.
- **Lost on time in a winning position** is read from the last move the app keeps for a game. Against Lichess's evaluations before and after the last move it agreed in 804 of 840 won positions and called 1 of 3,503 others won.
- **In a Review** the line about a move's time stands at 18% of key moments in rapid, 11 to 15% in classical and 1% in blitz. That somebody had 20 seconds or fewer left stands at about 4% in blitz.
- **How they stood when time ran out** (28 December, 2,225 losses on time by players from 600 to 2000, at Lichess's evaluations): in rapid 23% winning, 18% neither, 59% losing; in blitz 27, 19 and 54. So a Review says it of all of them, with what the opponent had left: in rapid, half still had 30% of their time or more.
- **The longest think of a game** (at least 20 seconds, no other as long) is a key moment one time in four, where other open moves are one time in eight: people think longest where it is hard. It would stand at 6% of key moments in rapid. It isn't said, as the Player remembers that move, and it doesn't tell them what to do.

## Long games say who doesn't resign

27 December 2026: 151 chess.com players picked at random, rated 500 to 1900, up to 1,000 rated games each of their rapid or blitz. "Long games: weak at" stood at 37 of them, and it held in later games. Stockfish 17.1 (depth 14) looked at the position after move 40 in all their 31,864 long games, and the score was held against what players of that rating make of such a position.

| | Players | Score in long games against the short ones | of that, the position at move 40 | what they made of it |
| --- | --- | --- | --- | --- |
| Weak at | 37 | −14.7 points in 100 games | −12.5 | −2.2 |
| Good at | 39 | +15.6 | +12.2 | +3.4 |

The weak ones resign 27% of their losses (others 42%, the good ones 60%): they play on in lost games until those are long. For 31 of the 37 most of the gap was there at move 40. The other 6 all lose on time more often than their opponents do. So long games are no trait any more, and the Coach's tool gives no verdict on games of some length.

What does set players apart after move 40 is the clock: with both clocks known, the true spread between them falls from 4.5 to 3.0 points in 100 games. How much more often a player's time runs out than the opponents' in the same games differs by 6 points in 100 games between players (one standard deviation, luck taken off), one half of a player's games agrees with the other (correlation 0.85), and it has nothing to do with resigning (−0.1). Without the games that were lost anyway when the time ran out, the order of the players is the same (0.93). In the newest 300 games 15 of 150 players are "weak at" it and 18 "good at" it. Of 21 who had a verdict in the 300 games before, 16 have the same one and none the opposite.

## Extra seconds for whose time runs out

27 December 2026: all rated Lichess games of November 2026 from 3 minutes up, 60 million, arenas and bots left out. Who runs out of time was read from the 1st to the 15th, in games without extra seconds, by the app's own rule. What they score was read from the 16th to the 30th, against what the ratings promise, each player against themselves: with extra seconds minus without, in points in 100 games.

| | weak at keeping enough time | like other players | good at it |
| --- | --- | --- | --- |
| 3+2 against 3+0 | +5.8 ± 0.8 (1,106 players) | +0.3 ± 0.4 | −3.4 ± 1.2 |
| 5+3 against 5+0 | +4.3 ± 1.5 (595) | −1.0 ± 0.6 | −5.7 ± 3.0 |
| 10+5 against 10+0 | +1.4 ± 2.3 (427) | −3.3 ± 0.5 | −0.2 ± 7.8 |

Players in the fifth with the most clock trouble who had no game with extra seconds in the first half gained too when they tried it, 4.2 ± 1.2 at three minutes. It is the same from under 1200 to 2000. Made-up results without any effect give 0, and 5 points put into them come back as 5. So the app says it to those who are weak at keeping enough time and mostly play 3+0 or 5+0, and to nobody else. October 2026, counted afterwards, says the same: +6.3 ± 0.9, +5.6 ± 1.6 and −0.4 ± 2.1 for the weak ones. Not measured on chess.com.

## Does a time target help whose time runs out?

28 December 2026. A human coach might say "keep two minutes for move 30" and look again after five games (issue 810). The Coach did much the same: told how much time the Player had left after 20 moves, it set a target for move 20. Rated games of Lichess without extra seconds, November 2026, 26 million of them, arenas left out. "Short of time" is read from a player's first games of the month, about as the app does it, and the rest from the games after.

Game against game, more time left goes with more points, but easy games leave more time. So stretches of 20 games of one player were compared, the clock read from every other game and the points, against what the ratings promise, from the games between. For 15 points of the starting time more at move 20, in 100 games:

| short of time | lost on time | points |
| --- | --- | --- |
| 3+0 (8,637 players) | −8.9 ± 0.6 | −3.3 ± 0.7 |
| 5+0 (5,796) | −10.1 ± 0.8 | −3.5 ± 1.1 |
| 10+0 (2,572) | −8.9 ± 0.8 | −5.8 ± 1.4 |

Later days of the month say the same (−2.4, −3.3 and −7.0 points), and so does October (−2.6, −4.5 and −7.0). Between the first and last 40 games of a player it is 0.0, +0.1 and −7.2, never clearly a gain. Everybody else loses 8 to 15 points. Nobody was told to hurry, and whoever plays faster may also care less that day, so this doesn't show that hurrying costs points. It shows no gain where one was promised. So the app no longer says how much time was left at move 20, and tells those short of time what is above. The table on extra seconds shows what did go with more points.

- **Five games are too few.** Somebody short of time who really keeps 15 points more is told from luck in 61 to 70 of 100 cases, with a false alarm in 5 of 100. It takes ten games (about 80), or twenty (about 90). At move 30 it is 30 to 36 of 100 after five games, as half the games end before.
- **Rushing can't be seen in five games at all.** Losing a quarter more in winning chances per move shows in about 16 of 100 cases, half more in 35.
- **The long thinks aren't where the time goes.** The two longest of moves 2 to 20 take a third of the time used by then, for those short of time and for everybody else.

## What do the last losses have in common?

28 December 2026. 24 Lichess players nobody had used, 880 to 1880, blitz and rapid, their last 60 losses each. After every tenth loss, the thing that most sets the last ten apart from what is typical at that rating, out of some twenty: a piece left, winning before, by which piece it was taken, one opening, one colour, played fast, and so on.

- **Apart from the clock it is luck.** Such a sentence comes in 0.33 of the moments, and in 0.32 when the losses are mixed from other players near that rating. In the next ten losses the same thing happens 1.01 times as often as is typical.
- **Losing on time is the Player's own.** Where it was a third or more of the last 20 losses, it was 4 to 6 of the next 10. Where it was less, 2 of 10. So a Review of such a loss says it, and says nothing else about losses in common.
- **A piece left somewhere in the game is what everybody does.** Of 3,518 sides of games by players rated 400 to 2300, by this app's Engine: 83% of games at 700, 69% at 1200, 61% at 1600 and 50% at 2000. In the games they lost: 92%, 86%, 78% and 67%. The Coach once told somebody of 1620 that 12 of 22 was the mistake they keep making. Now it is told what is usual.

## No other choice suits one kind of player

27 December 2026. Extra seconds suit whose time runs out. Does another choice suit players with another habit? All 93 million rated Lichess games of November 2026 from bullet up, bots left out, counted as above: habits from the 1st to the 15th, results from the 16th to the 30th, each player against themselves, less what made-up results give. Nine choices, and for each the highest and lowest tenth in five habits: losses on time, resigning, walking away, time left after 20 moves, and results that come in runs. Mark, set before: 3 points in 100 games, unlike other players, in November and again in October.

| Choice | Everybody, November | October | Furthest group in November | The same group in October |
| --- | --- | --- | --- | --- |
| Next game within a minute of a loss, not after half an hour | +0.3 ± 0.1 | +0.4 ± 0.1 | +1.8 ± 0.3 | +1.8 ± 0.3 |
| The same after three losses in a row | 0.0 ± 0.2 | 0.0 ± 0.2 | −1.6 ± 0.6 | −0.6 ± 0.6 |
| Ten minutes or longer right after bullet | −2.0 ± 1.0 | −2.3 ± 1.0 | −3.8 ± 4.6 | +2.0 ± 4.5 |
| First game of a sitting, not the second or third | −0.6 ± 0.1 | −0.5 ± 0.1 | −1.1 ± 0.2 | −1.1 ± 0.2 |
| Tenth game or later, not the first three | +0.7 ± 0.1 | +0.7 ± 0.1 | +1.7 ± 0.2 | +1.5 ± 0.2 |
| Rematch after a loss, not somebody new | −1.7 ± 0.2 | −1.5 ± 0.1 | −2.6 ± 0.5 | −2.3 ± 0.4 |
| 1.e4, not 1.d4 | −1.0 ± 0.2 | −1.3 ± 0.2 | −1.5 ± 0.8 | −1.6 ± 0.8 |
| 1...e5, not 1...c5 | −2.2 ± 0.4 | −1.9 ± 0.4 | −4.3 ± 1.4 | −1.8 ± 1.2 |
| 1...d5, not 1...Nf6 | −1.3 ± 0.5 | −1.1 ± 0.5 | −2.6 ± 1.8 | −2.3 ± 1.8 |

**Nothing passes.** Of the 90 looks two passed in November, both for 1...c5 over 1...e5: quick players (in the table) and those whose results come in runs (−3.7 ± 1.5). In October they were −1.8 and −2.5, near everybody's −1.9. One look passed in October only. Bullet before a long game is rare, 1 player in 35 did both, so its groups are too small to rule out 4 points. What does belong to a kind of player is again the clock: whose time runs out gains 1.5 to 1.8 by playing on at once after a loss, and in long sittings. It is real, and too little to tell anybody. So the app gives no such advice, and more habits needn't be tried on these choices.

**Nor do people relax when they are winning.** On average they spend 4% less time on a move three pawns ahead than in a level position with the same clock. Some slow down there and some speed up, and that is weakly a habit (halves agree at 0.35). The fifth who slow down most score 6 points in 100 fewer won games than the fifth who speed up most, with ratings, evaluation and both clocks alike. But they score 5 fewer from level positions too, and it is mostly losses on time: the clock, which the app already tells them about. October says the same.

## Resigning too early

27 December 2026. What does it cost to resign, and does it belong to a person? Marks set before: 1.5 points in 100 games for a third of the players under 1600, or 1 resignation in 10 in a position that is held or won 3 times in 10.

**The price, three ways.** The first two on 350,000 rapid player-games with Lichess's evaluations, November 2026, players under 1600.

1. What do people who hardly ever resign (at most 1 loss in 4, by their other games) score from positions like those in which others resign: evaluation, material, move, both clocks and ratings alike? 8 points in 100 at the average resignation, so 1.6 to 2.0 points in 100 games.
2. Who gets as far behind and seldom resigns, against who often does: 3 to 6 points in 100 for each game not resigned, so about 1.1 points in 100 games. This one asks nothing of the positions, but whoever plays on for their rating is weaker for it on the board.
3. Maia-3 played on, eight times each, from 240 positions somebody had resigned and 240 with evaluations like theirs in which nobody did. At the same evaluation it scored 4 to 6 points less from those that were resigned: they are worse than they look. From the others it scored what people really did (37 and 21 in 100, people 37 and 23).

So it is a little over 1 point in 100 games, under the first mark, and the first count of 2 to 3 was too high. Most of it isn't in lost positions but in the resignations that come far too early: to 5.5 pawns behind by Lichess's evaluation, 3.6 by this app's Engine, somebody who plays on still scores 25 in 100. That is 1 resignation in 9 on Lichess and 1 in 10 on chess.com. Further behind it is 18 and then 9.

**It belongs to a person.** On 140 chess.com players (up to 600 games each, 29,700 resignations, Stockfish 17.1 at depth 14), half resign too early in fewer than 1 of 100 games, a quarter in 3 or more and one in ten in 5 or more. One half of a player's games agrees with the other at 0.93. Held against their opponents in the same games, as with the clock, the true spread is 2.6 in 100 games. 14 of 140 are "weak at" it in their newest 300 games and 13 "good at" it. It holds in games not counted yet: the 9 players who were weak at it in their first 100 games did it 8.0 times in 100 games after that, their opponents 2.1 times, and none of the 9 did it less than their opponents. After 300 games it was 12 players, 7.3 against 2.0, and one of them less.

**What those games look like** (2,900 of them): 28% weren't even a pawn behind, some of those people will simply have had to leave; 31% had just lost a piece or more; 21% were over within ten moves; 4% were short of time.

Whether anybody scores more once they are told isn't known. The app says it in the Review of such a game and counts it, and gives no advice about lost ones.

## How a piece comes to be left

27 December 2026. A piece left to be taken could be taken before the move too, or is the one that moved, or was safe until another one moved. The piece is the one the best reply takes, else the most valuable one.

| | Already | Moved there | Left without cover |
| --- | --- | --- | --- |
| 4,417 pieces in 1,759 games of November 2026, by this app's Engine | 48% | 35% | 17% |

- **It is the same at every rating** from 300 to 2200: of the first two kinds, "already" is 53 to 64% in each band of 300, without a trend.
- **People differ in it, and stay as they are.** The 28 players above, 15,373 pieces: "already" is 48% in one and 71% in another. A player's odd and even games agree (correlation 0.67), and so do their first and second half (0.62). True spread 0.22 (log of the odds), 1.09 times as noisy as a coin toss.
- **Said only where it is more of theirs than of others':** after 100 games for 4 of the 28, 3 of whom lean the same way in all their later games; after 150 for 3, all 3 of whom do. Nobody was told the opposite later.
- **What it costs:** pieces left are 63% of what mistakes give up at 300 to 600, 49% at 900 to 1200, and 36 to 42% above 1200.

## One thing to work on

Of the 20 players followed for a year, counted every 25 games from the hundredth on, 76 in 100 times there was no weakness, the clock and resigning not looked at, 21 times one and 3 times more. So "How you play" said first what to work on, and to most people that nothing stands out. Which one came first where there are several went by what 300 rating points are made of: 116 of them are pieces left to be taken and 44 missed chances.

29 December 2026: 20 other players (6 on Lichess, 14 on chess.com, 489 to 2019 there), as they stood on their last five Mondays. One plays only bullet and isn't counted.

| Of 19 players | Led by what stands out | Led by what costs the most (what the app does) |
| --- | --- | --- |
| Named something else within the month | 6 | 2 |
| Named something else than what costs them the most | 10 | 2 |

"Costs" is winning chances given up in open positions, in points for 100 games, for pieces left, free pieces missed, mates missed and the first ten moves; for time, what the position was worth when it ran out; for won games, what was missed of the point. Pieces left cost 7 to 41 points, the middle player 25, and are 25 to 54% of all that mistakes cost. Time cost the most for one, with 17 points. Mates missed in open positions cost nobody a point, yet "Look for a quick mate" had led for one player on all five Mondays. Resigning too early, which led for two, cost at most 2. Both who are named something else are sent to their clock, and both changed to it within the month: they leave as few pieces as players 400 points higher, so there is less to win there, and one of them lost 102 of 300 games on time.

**What do players 200 points higher do?** Pieces left to be taken, in 40 moves, from the line fitted on 1,630 games:

| Rating | 600 | 800 | 1000 | 1200 | 1400 | 1600 | 1800 | 2000 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Left in 40 moves | 4.8 | 3.4 | 2.4 | 2.0 | 1.6 | 1.4 | 1.1 | 0.9 |
| 200 points higher | 29% fewer | 29% | 17% | 17% | 17% | 17% | 17% | 17% |
| Luck in 300 games | 4% | 4% | 5% | 6% | 6% | 7% | 8% | 8% |

So the next 200 points are more than luck, at every rating. Somebody who leaves as few as those already is told of players 400 points higher.

**What the Coach is told of them.** Asked "What does somebody 200 points higher do that I don't?" and "What separates me from players 200 points above me?" about ten real players, the real Coach said in 12 of 20 answers that the app hasn't counted players 200 points higher, or only some of it: the goal names those 400 points higher, or nobody, where the next 200 are close. With one line of what players 200 points higher leave to be taken and score once winning, all 20 answered with it. Six of the ten already leave as few as those, and hear that too. With their share of free pieces and quick mates in the line as well, it named gaps that luck explains, and quick mates as the main thing, which cost next to nothing.

**When the goal doesn't move.** 29 December 2026, the 20 players above (for the second part the 16 with 250 games or more). Simulated players read "in 54 of your 79 games since" and stopped looking. Two questions:

*Is there a smaller job of their own?* That is, one kind of piece or one way of leaving it that is the commonest in both halves of their games and at least a third in both.

| What they leave | Same in both halves, a third or more | |
| --- | --- | --- |
| By the piece | 20 of 20 | Always the pawn (39 to 57%), so it says nothing about anybody |
| By how: the opponent's last move had just attacked it, it could be taken for longer, moved there, uncovered | 6 of 20 | "Moved there" and "just attacked" are about a third each for nearly everybody |

Ten were asked for, so the app proposes none. After 20 games the commonest way agrees with that of all their games in 57 of 100 cases.

*Which count shows a change first?* Stretches of their own games drawn at random, with a quarter or half of what they left taken out, looked at after every third game from the 10th to the 80th:

| | Half as many: seen by game 40 | by game 80 | A quarter fewer: by game 80 | Nothing changed, "less often" said | "more often" said |
| --- | --- | --- | --- | --- | --- |
| Games with at least one, luck below 1 in 1,000 (before) | 19% | 56% | 5% | 0.5% | 0.3% |
| Games with at least one, 1 in 100 | 44% | 81% | 21% | 3% | 3% |
| Times for each move, 1 in 1,000 | 26% | 71% | 8% | 0% | 0.7% |
| **Times for each move, 1 in 100 (now)** | **59%** | **89%** | **26%** | **1%** | **3%** |

What the app does instead: after 20 games without a clear change the empty box of How you play asks the Coach "Nothing changes. What else?". For four of these players the real Coach named something of their own each time: extra seconds, the clock, and two opening positions they keep getting wrong. Asked "What can I do differently?" it said the goal again to all four.

In the real order of their games, from 108 starting points, nobody would have read "less often" and 4 in 100 "more often". A small gain still can't be seen in 80 games, by any count. Nothing here shows that working on it helps.

**The first ten moves as a goal of their own?** No (29 December 2026). What somebody loses there is their own more than anything else is: the halves of their games agree 0.77 with rating and speed taken out. The rule tried: "weak at" them by the app's count, and more to win there than with pieces.

| | Get this goal | |
| --- | --- | --- |
| The 19 players above, on five Mondays | 1 (3 to 6 were asked for) | Not in the older half of their games. None of the 6 rated below 1200 |
| 640 Lichess players, 1200 to 2050, some 140 games each | 3 in 100 (12 to 35 asked for) | Of those told by one half of their games, 20 to 40 in 100 are told again by the other, where pieces are worth as much or more |

Of what the three of the 19 who are weak there lose in those moves, a third to a half is pieces left, which the common goal is about. Three others leave fewer pieces than most and still lose the most by it: the page says both.

## The same decision in another position

27 December 2026 (issue 783). 79 Lichess players rated 900 to 2100, their newest 300 rated blitz or rapid games, the first 20 moves while the game was open, Stockfish 17.1 at depth 10. A player goes back to h5 with the bishop after h3, six times, twice from a slightly different position: is that one mistake? Several meanings were tried. Each needs the same wrong move by the same piece, wrong in both positions. The test: two of their last three times wrong with that move, and now a position they had never met.

| What else is the same | Wrong again | Players of their rating in those positions, by Maia-3 | Other players' own moves there | More than from identical positions, usual player |
| --- | --- | --- | --- | --- |
| The opponent's last move, any board | 42% | 34% | 30% | 23 |
| The opponent's last move, at most 6 squares differ | 43% | 27% | 24% | 2 |
| **Two of three: the opponent's last move, the better move, the punishment; at most 8 squares differ (what the app does)** | **53%** (212 times, 61 people) | **27%** | **25%** | **3** |

- They played the very same wrong move in 38%, where Maia-3 expects 9%. Twenty of the 79 were known from before. The others alone give the same picture: 55% against 27%.
- Identical positions give the usual player 10.
- Read by an AI, 40 pairs drawn at random each time, knowing what was being tested: with only the opponent's move and 6 squares, about 30 were one mistake with one reason; with two of the three, 37.
- After three right in a row they are right the next time in 82% (274 times), so "you got over it" holds here too. After one right move it is 47%, after two 66%: the app goes on calling it a mistake that repeats and says that the last time was right.
- On 23 December "the same idea in another position" had failed. It matched how a mistake was punished. This matches the move on the board as well.

## Is that a lot, for my level?

28 December 2026. Thirty ways of playing, written down before anything was counted (castling early, the queen out early, a bishop on the long diagonal, taking back, giving check). For each: how often a player does it in a game, and how often their opponents do in the same games.

**Players of one level really differ, and stay as they are.** 263 random chess.com players rated 450 to 1600 with 200 to 300 games each, counted in two groups, and 301 Lichess players of 2014 rated 1400 to 2000. After taking out rating, speed and luck, the true spread is 8 to 180% of the usual amount. A player’s odd and even games agree at 0.8 or more in 24 of the 30.

**The opponents are a fair measure.** Told only at 3.3 standard errors and 1.25 times as often (or as seldom), after 100 games:

| | chess.com, second group (152) | Lichess (301) |
| --- | --- | --- |
| Things told to a player, of 30 (middle one) | 4 | 3 |
| On the same side of their opponents in their later games | 97% | 98% |
| On the same side of other players of their rating | 94% | 94% |
| Told by luck alone, the sides of each game swapped at random | 0.1% | 0.1% |

The mark had been 15 ways of playing in which one player in five is told something. After 100 games it was 6, after 200 it was 13. Taking back is where opponents are the poorest measure (74%), so it isn't among those the Coach hears without asking.

**What a habit costs is not told beside others.** Whether a player's mistakes in it are more or fewer than usual hardly agrees between their odd and even games: 0.05 to 0.3 for most of the 30 (916 Lichess players, 172,000 games).
