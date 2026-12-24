# What strong players do next in an opening

Measured in December 2026 for `packages/web/src/lib/opening-plans.json`. All games are rated Lichess games of 8 to 25 minutes a side, with players at most 200 points apart and at least 18 moves by each side: 251,416 from October 2026, and 64,031 from November to check them.

## The question

Can real games tell a Player one step of the plan in their opening, so that no plan has to be copied from a book?

A game belongs to the last of the app's opening notes that it meets in its first ten half-moves. A step is a piece or a pawn that goes to a square without taking anything, after that note and by move 18. Castling is left out, as it is no plan of one opening. The 40 openings that players rated 1100 to 1300 meet most were tested.

## The result

The mark set beforehand was 25 openings of 40 with a step that players rated 1800 to 2200 make in at least 40% of games and at least 10 points of 100 more often than those rated 1100 to 1300, that holds on the other half of the games, and that Stockfish grades Good in at least 85% of the games where it was played.

| | Openings of 40 |
| --- | --- |
| Moves 8 to 18 only | 7 |
| After the note, by move 18 | 34 |
| The same, and again in the November games | **33** |

The first row was the first reading of the mark, and it failed. The second is a second try on the same games. The November games had been used for neither.

What sets the stronger players apart comes early: which pawn supports or attacks the center, and where the pieces first go.

## What the app may say

A step is used only if it also happens at least 10 points more often there than in all games of strong players with that color, so that it says something about this opening, and if Stockfish grades it Good in at least 75% of the games in which a player rated 1100 to 1300 played it. That leaves 27 openings with enough games. From those the app uses 41 sentences, one for each side at most.

| Opening | Side | Step | 1800 to 2200 | 1100 to 1300 |
| --- | --- | --- | --- | --- |
| Closed Sicilian | White | f4 | 74% | 17% |
| Queen's Gambit Declined | Black | Nd7 | 62% | 22% |
| Exchange Caro-Kann | White | c3 | 60% | 23% |
| Two Knights, after Ng5 | Black | Na5 | 59% | 27% |
| Quiet setup with e3 | Black | c5 | 58% | 25% |

- **"Strong players often…", never "this wins more".** Strong players who made a step scored 0.8 points in 100 games more than those who didn't, which is nothing.
- **Only at the opening's last note.** After `1. e4 c6 2. d4 d5` some steps are common only because White didn't push past.
- **The reason in a sentence** ("so that d4 has a pawn behind it") says what the step does on the board. It wasn't measured.
- Stockfish turned down steps that are common and often wrong at that moment, such as f4 in the Vienna and h3 in several openings.

Count again when an opening note is added or moved: a new note takes games away from the one before it.
