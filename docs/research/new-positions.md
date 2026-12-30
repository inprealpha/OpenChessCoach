# Positions from other people's games, for Safe moves

Made in December 2026 (scripts and marks: `new-positions-in-practice` in the project's evidence, outside the repository), for the Safe moves among the Puzzles, which stood in Second chances until 28 December. All games are public Lichess games of August, October and November 2026, rated, 3 minutes a side or longer, both players rated 700 to 1950.

## How they were picked

One position is drawn from each game, before looking at what was played: from move 8 on, not in check, neither side winning clearly. Maia-3 says which moves players of 800, 1000, 1200, 1400, 1600 and 1800 are likely to choose there, and the Engine what those cost. Then `data-prep/new-positions.ts` grades each position with the app's own desktop Engine and keeps:

- **With a trap**: the move most often played wrongly costs at least 0.26 on the grader's scale, which goes from −1 to 1. A Mistake starts at 0.2. The margin is there because a move graded right at that line stops being a Mistake in a deeper search for one position in seven. From 1400 up at most 90 in 100 find a sound move there.
- **Without one**: no move that 5 in 100 or more would play costs more than 0.14, and most of what they play is sound.

Each position without a trap was chosen for looking like one that has one: the same number of pieces, captures and checks, as much under attack, the same side to move.

| Rated about | 800 | 1000 | 1200 | 1400 | 1600 | 1800 | All |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Positions | 164 | 224 | 258 | 200 | 165 | 155 | 1,166 |
| With a trap | 82 | 112 | 129 | 160 | 132 | 124 | 739 |

Below 1400 half have a trap, whichever side moves, and in each four in a row two do: by chance alone, one first evening in 128 would have had no trap at all, or nothing else. There the question is which of three moves are mistakes.

**From 1400 up four in five have one**, four in each five in a row. There the Player finds a move of their own, and while only half had a trap, the move players of the level choose most often was sound in 84 of 100 positions. Playing without looking was nearly always right. The added traps were picked so that this move fails more often, and that somewhere between 13 and 87 in 100 find a sound one, by nothing else. They stand as far into their games as the positions without a trap.

| Rated about | 1400 | 1600 | 1800 |
| --- | --- | --- | --- |
| The usual move is sound, before | 84 in 100 | 84 | 83 |
| The usual move is sound, now | 59 in 100 | 60 | 64 |
| Over 90 in 100 find a sound move, now | 17 in 100 | 18 | 19 |
| Under 10 in 100 do, now | 1 in 100 | 2 | 3 |

## What was checked

| Mark, written down first | Result |
| --- | --- |
| Graded again two plies deeper, 49 of 50 stay right | 100 of 100, and all 452 traps from 1400 up at the time |
| All searched again at depth 18, and what looked wrong at 24 (December 2026) | At 18 every trap and every set of three moves is right. In 11 of 1,173 the best move or the grade of another one was wrong: nine got the deeper lines. Two went, as the best move was the trap, or the trap no Mistake any more, and five others to keep the share of traps |
| Enough for a year at three a day: 1,095 | 1,166, from the nearest level first, then the next |
| Less than 100 KB on a phone | 37 KB for a week: the phone keeps 21, the rest stays on the desktop (284 KB in the download, compressed) |
| Whose move it is, or how far on the Player is, doesn't tell a trap within 10 points | The same share for both sides, and for each half of a level within 1 in 100 |
| No more words than for one of the Player's own | 137 for question and answer together on average, 176 for the Player's own |

**Can they be told apart by a rule of thumb?** The best single one, how many checks there are, is right for 57 pairs in 100. A small model that sees all thirteen measures of the board (how many captures, what is attacked, who is ahead) is right for 62 positions in 100. Some of that is what the Player should learn to see.

How many go wrong there is Maia-3's estimate, not a count from these positions. On 900 others picked the same way, where the move really played is known, the words the app used ("About half" from 0.5 on) were too low: 68 in 100 went wrong. So it says "Many" from 0.42 and "More than half" from 0.65 ([how it was measured](how-common-is-a-mistake.md#in-somebody-elses-position)).

A Player who does all eight a day and never plays gets through the set in about five months. Then the screen asks for games of their own, as it did before.

## Making more

Run `data-prep/three-moves.ts` afterwards, or a Player below 1400 loses the three moves to judge. Then `data-prep/amounts.ts`, which checks every amount the app names there (“Black loses a rook”) with a much deeper search, and `data-prep/taking-back.ts`.

`node data-prep/new-positions.ts <positions.jsonl> <graded.jsonl>` takes positions with the moves that led to them and how likely each move is, keeps what it has graded, and writes `data/new-positions.json`. When the Engine, its depth or the grades change, run it again with an empty second file, then with `--check`. A trap the app no longer grades as a Mistake is left out while the app runs.

Ten were taken out later. In two, the app said that a bishop is lost where another piece comes back for it. The other eight went with them, so that four in five still have a trap whichever side moves.

Another 44 went when every amount was checked with Stockfish, at last at depths 28 and 30: the app’s own lines are short, so it named more than is really lost or won at about 60 positions, and the wrong piece coming back at some more. Most kept their place with the deeper line, marked `deeper` in the file, which the desktop’s Engine then says there instead of its own. The others went, with partners, so that the shares above stay.
