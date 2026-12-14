# What can a few remembered answers tell a chess coach?

**Use a recent miss to offer one fresh position. Let the player choose how the hint appears.** In this exercise the player predicts whether a recapture allows mate in one, then shows a move or points to a blocker. A small history can guide scheduling. It gives little basis for declaring one teaching method better.

## How a 50-point lead appeared by chance

An early rule alternated two hints, marking a square or changing sides. Once each had two completed follow-up checks, a gap of at least 50 percentage points favored the hint with the higher success rate.

Suppose the two hints work equally well and each check independently succeeds half the time. The first four results have 16 equally likely patterns. Each hint can have zero, one or two successes in **1, 2 or 1** ways respectively. Ties account for 1² + 2² + 1² = 6 patterns. Of the other ten, eight have a one-success gap and two have a two-success gap.

**The rule therefore picks a winner in 10 of 16 patterns (62.5%).** Across those ten patterns, the chosen hint averages **80% success** and the other **20%**. The split appears because the same four answers both select the winner and measure how well it did. Both hints still have a 50% chance on the next check. The 62.5% describes this chance model conditional on four completed checks. Only five patterns reverse the usual next choice.

Timing also affects the decision. Twelve completed visits give eleven follow-ups with 2,048 possible histories. At two-day intervals the early rule departs from alternation at least once in 1,152 histories (56.25%). At eight-day intervals its rolling 21-day window holds at most three follow-ups, too few to compare. The revised rule drops this comparison. It honors an explicit preference. Otherwise it marks a square after an initial miss and changes sides after a correct demonstration. If a fresh check is still hard, it tries the other cue once. This leaves the saved preference alone.

## Two ways the original schedule got stuck

The simulation starts at its designated opening board in the [72-board bank](../transfer-bank/README.md), a defence position. The [archived script](audit.py) supplies the topic and a first-option flag for each position. All 72 topics agree with the verification bank. In 25 cases the flag differs from the mate result for the first move in the coordinate-sorted file. Either order is possible on those boards. The original presentation order cannot be confirmed from the file. Only the topic affects the scheduling simulation. In 36 positions one recapture blocks the attack. In the other 36, the defence group, the attacking move is legal after either recapture. The archived flags mark the first option as allowing mate in 22 defence positions and 14 line-blocking positions. Repeatedly choosing one topic changes the mix of answers.

- With one hinted board every three days, even a player who demonstrated every answer received **36 defence positions in a row**, then 36 line positions. Each follow-up created another follow-up.
- After one miss, returning two days later and succeeding on 24 more boards still produced **25 straight defence positions**. The first miss stayed eligible throughout the sitting.

The revision normally switches topics. If the preceding board left an idea unresolved, it offers a fresh board on that topic 2–21 days after the hint, provided the last two boards were not already on that topic. It measures the gap from seeing the hint to opening the next board. Pausing for two days before revealing a hint no longer creates an immediate delayed check. Topic switching depends on having unused positions left in both groups.

## Scheduling comparison

Each rule ran on 3,000 synthetic histories of 12 boards, one every three days. Each board had an independent 30% chance of a missed demonstration. All received hints. Each rule began on the same position and drew unused boards. The shuffle and fixed pairs ignored prior answers.

| Rule | Next board revisited the missed topic | Both topics by board three |
| --- | ---: | ---: |
| Shuffle | 4,920 / 9,991 (49.2%) | 2,310 / 3,000 |
| Fixed pairs, two defence then two line | 5,489 / 9,991 (54.9%) | 3,000 / 3,000 |
| Early rule | 9,991 / 9,991 (100%) | 0 / 3,000 |
| Revised rule | 7,784 / 9,991 (77.9%) | 3,000 / 3,000 |

The revisit denominator counts misses followed by another board 2–21 days later. A perfect revisit rate can mean the other topic disappeared. When the assumed miss rates changed to 10% for defence and 60% for lines, the revised rule revisited 67.4% of eligible misses versus 49.8% for shuffling. Different topic mixes now produce different denominators. With daily visits no adjacent pair qualifies.

The simulation measures scheduling opportunities and assumes no learning effect. No people were assigned hints. A correct prediction followed by a prompted demonstration cannot establish what the player foresaw.

## Reproduce

Run `python3 -B audit.py --check` with Python 3.9 or newer. The [standalone model](audit.py) includes the anonymous sequence of topic and mate labels, exact enumerations, both counterexamples and fixed simulation seeds. The [full counts](results.json) also cover daily visits and three boards per weekly sitting. The model checks these scheduling rules independently of the interface.
