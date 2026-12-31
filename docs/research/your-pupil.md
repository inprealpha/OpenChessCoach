# Can a rule in somebody's own words be tried out?

A one-off measurement, 31 December 2026, before the app had a pupil to teach. The marks were written first. They, the scripts and every answer are kept outside the repository, with the project's evidence (`direction-2026-12-31-big-step`).

## How

Positions: public Lichess games of October 2026 between players rated 800 to 1400, one turn from each, kept when the game was still open (8 to 92% for the side to move). Stockfish scored every legal move to depth 10. Maia-3 said how likely a player of 1000 is to play each. The pupil's own move was drawn once by those chances, mistakes included. `data/pupil.json` has the first 1,000 of the 3,292.

Rules: advice that real people gave beginners on forums, said again in our own words. The Coach turned each into conditions on a table of the legal moves. The pupil then played the likeliest move that kept the rule.

## What came out

| | mark | result |
| --- | --- | --- |
| Rules turned into a condition that agrees with a second reader on 11 of 12 moves or more | 18 | 27 of the 29 that can be one |
| Rules that save a mistake somewhere and lead to one somewhere else | 15 of 30 | 28 |
| Put right by saying the rule anew: the cost falls by a third or more, the help by less | half | 3 of 24 |
| Put right by adding "not when…" | half | 14 of 18 |
| Simulated players who said what they learnt about their rule, and who would teach another | 5 and 4 of 6 | 5 and 5, on the second try (5 and 2 on the first) |

Only 2 of the 18 rules that were put right did better than no rule at all. So the app never says that a rule is good for the Player's chess. It shows a place where it helps and one where it goes wrong.

The first try with simulated players failed because the pupil stopped keeping a rule where they gave it a new order ("take the queen first"), and because nothing showed whether a correction had arrived. So what it is taught is a list in order, written anew after each correction, and the position that went wrong is tried again first.

All six simulated players would rather have played a game. Whether real people enjoy it, or play better for it, isn't known.
