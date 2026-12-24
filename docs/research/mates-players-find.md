# How long a mate do players find?

A one-off measurement, 23 December 2026, to decide when "White mates in 8" is a reason a Player can use. The scripts and counts are kept outside the repository, with the project's evidence (`main-reason`).

## The question

A forced mate is always a true reason why a move fails. To somebody who can't see the mate it explains nothing. So: how long a mate do players of each rating carry out?

## Data

18,727 rapid and classical games from the Lichess open database, July 2020, all those with computer evaluations in the first part of the file. For each player's first forced mate in a game, did they give mate in the number of moves it takes, without a slip? Games that ended before that with no slip, mostly by resignation, are left out.

Counting only "the mate was still there after the move" is too kind: any strong move keeps a mate in 8 alive, and 60% of moves did.

## What came out

Share of mates carried out, with the number of chances in brackets.

| Rating | in 1 | in 2 | in 3 | in 4 | in 5 |
| --- | --- | --- | --- | --- | --- |
| 800 to 999 | 52% (64) | 32% (28) | 46% (13) | 5% (21) | 11% (9) |
| 1000 to 1199 | 69% (269) | 39% (127) | 20% (80) | 18% (50) | 8% (60) |
| 1200 to 1399 | 77% (454) | 50% (223) | 27% (109) | 18% (114) | 21% (99) |
| 1400 to 1599 | 80% (552) | 61% (295) | 42% (190) | 23% (145) | 17% (132) |
| 1600 to 1799 | 80% (427) | 58% (201) | 36% (129) | 22% (98) | 23% (91) |
| 1800 to 1999 | 82% (230) | 72% (105) | 39% (64) | 31% (71) | 27% (59) |

Of mates in 8, players below 1400 carried out 6% (16 of 279).

## What the app does with it

The longest mate given as a reason is **3 moves**, at every level. From 3 to 4 moves, players rated 1400 or more fall from 39% to 25%, and those below from 25% to 17%. For a longer mate the app says what is won on the way, or nothing.

One length for everybody keeps it simple. Below 1400 a mate in 3 is found only 1 time in 4, but the app writes its moves out, and following a line is easier than finding it. That last step is a judgement: nobody measured how well players follow a line they are shown.
