# Can a question come back in the same player’s games?

**Yes, especially after a check.** Of 1,227 sampled accounts with six games, 827 could start “Could the king stay put?” in game one. In games two through six, 820 had another opportunity and 573 encountered both answers when the starting position is included. For players with a first rating below 1500 the corresponding counts were 191, 191 and 114 out of 273. A matching offer does not establish that anyone opened it, learned or improved.

## Locked comparison

Each row is a separate hypothetical choice. A player can qualify for several rows, while the browser keeps only one question. A contrast means that the existence of a legal move answering the prompt changed relative to the anchor. A positive answer requires demonstrating such a move.

| Saved question | Players | Game one offers | Also game two | Also any of next five | Contrast in first return | Contrast within five |
|---|---:|---:|---:|---:|---:|---:|
| Could the king stay put? | 1,227 | 827 | 587 | 820 | 322 | 573 |
| Could another piece take? | 1,227 | 220 | 49 | 142 | 76 | 83 |
| Did the king have to take? | 1,227 | 220 | 49 | 142 | 34 | 45 |
| Could I take back at once? | 301 | 120 | 120 | 120 | 53 | 106 |

The same checking moves qualify for both king-capture questions. The first asks whether another piece could capture. The second asks whether *any* alternative to the king capture was legal. On 121 of the 142 first returns, an alternative existed.

| First return, conditional on matching | Returns | No such move | First legal move works | Uniform legal move, expected | Every legal move works | Same correct answer throughout¹ |
|---|---:|---:|---:|---:|---:|---:|
| King stays | 820 | 235 | 448 | 336.7 | 56 | 12 + 6 |
| Other piece | 142 | 85 | 39 | 22.5 | 0 | 44 + 2 |
| Alternative to king capture | 142 | 21 | 87 | 79.7 | 0 | 1 + 8 |
| Take back | 120 | 47 | 8 | 5.2 | 0 | 3 + 0 |

¹ Players whose anchor and *all* matched returns shared one correct answer, split into “none” + a common move in absolute UCI coordinates. Only one first-return board repeated the original position key, in the king-stays row. Blindly copying the anchor’s first correct answer succeeded on 88, 49, 9 and 31 first returns, respectively. The first legal move is the rules library’s enumeration order. A uniform legal move never guesses “none”.

**Who is missing?** In the original 2,048-account sample, including short histories, 1,306 had a king-stays anchor, 1,138 had at least one subsequent game and 1,074 had a match. In the six-game group only 454 of the 827 anchors had another UTC date in scope. Of those 454, 417 matched on a later date and 239 contrasted then. Five later games can occur on one day.

**How the anchor differs for recapture.** Check prompts depend on the player’s check. For recapture we sampled the first 512 accounts and tried the player’s first capture in game one. Of 479 with an analyzable reply, 211 had an offer using the bundled verify Engine’s first candidate. That capture was actually played in 156 of those 211. Subsequent matches require a real recorded capture. Other possible starting moves were not searched.

## Exploratory comparison of the automatic fallback

The [secondary protocol](EXPLORATORY.md) uses the same complete windows. The browser retains the question, with no original board or answer for this comparison. We tested which eligible ply to choose *within the current game*. Each cell counts players with a contrast **on first return / at least once in five games**. Uniform selection is the exact expectation over eligible plies. Fewest and most count all legal replies on the prompt board, prefer at least two and break ties by earliest. Each method falls back to the earliest eligible ply. None fills a missing offer.

| Question | Returning / seeded | Earliest | Uniform | Fewest | Most | Upper bound¹ |
|---|---:|---:|---:|---:|---:|---:|
| King stays | 820 / 827 | 322 / 573 | 373.0 / 659.7 | 385 / 670 | 311 / 556 | 563 / 766 |
| Other piece | 142 / 220 | 76 / 83 | 75.5 / 83.9 | 73 / 81 | 77 / 85 | 80 / 90 |
| Alternative to king capture | 142 / 220 | 34 / 45 | 32.7 / 42.7 | 30 / 39 | 30 / 39 | 36 / 48 |
| Take back | 120 / 120 | 53 / 106 | 55.1 / 114.6 | 58 / 112 | 54 / 113 | 115 / 120 |

¹ First opposite answer if available, assuming access to the missing original result and the answer on every candidate. This measures room for contrast. Selecting on answers could give the result away. For the alternative to king capture, even the total legal move count determines the answer. Only 23 of 142 returns for either king-capture question offered more than one eligible ply.

For king-stays, fewest gained 114 contrasts and lost 51 versus earliest. That leaves just 12 more than uniform selection in 820 returns. The gain came from more original yes → later no cases (162 to 245) while the reverse fell (160 to 140). Most cut forced boards from 81 to 33 and boards where every legal move works from 56 to 35. It raised positions with both a successful and an unsuccessful legal reply from 529 to 583, while fewest cut them to 430. These objectives pull in different directions.

For recaptures, taking the first eligible ply after ten full moves gave 59 first contrasts, gaining 29 and losing 23. Preferring multiple *successful* answers used the solution and reduced five-game contrasts from 106 to 87. These exploratory counts support no general rule for choosing a better exercise. [All comparisons](exploratory.json) include move-guess controls and results across matched games.

In a [further comparison](KING.md), preferring a board with a king move and at least two legal replies cut the forced first returns from 81 to 35. It also lowered the contrast count. Scoresheet keeps the selected move when eligible, then the first match.

## Scope and reproduction

The [protocol](PROTOCOL.md) was fixed before public-game matching. From the CC0 Lichess standard January 2013 file, 120,934 of 121,332 games passed the real-time, named-player and record filters. There were 4,858 eligible accounts. We selected by hashed account name, used their first observed game and up to five later starts, and replayed their own side regardless of colour. All selected scoresheets parsed. This archive also supplied practice positions and related studies. The sample is historical and active accounts are overrepresented in complete windows. The comparison assumes a finished, counted own Review, a saved question and cursor zero. It exercises the matcher and rule checks, without measuring the save flow, usability or learning.

Use [OpenChessCoach at 66f4559](https://github.com/inprealpha/OpenChessCoach/tree/66f4559e5bde1030f998dd7e867027fa5d1caaa2) and the [January 2013 standard archive](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst) from Lichess contributors under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). With Node 24.22.3, zstd and installed project dependencies, run from this directory. Set the two variables to the project root and the archive file. Hashes and absolute counts appear in [the aggregate](aggregate.json). The exploratory check verifies that it reproduced the primary counts.

```sh
node returns.mjs "$PROJECT" "$ARCHIVE" > rebuilt.json
cmp aggregate.json rebuilt.json
node explore.mjs "$PROJECT" "$ARCHIVE" > rebuilt-exploration.json
cmp exploratory.json rebuilt-exploration.json
node king.mjs "$PROJECT" "$ARCHIVE" > rebuilt-king.json
cmp king.json rebuilt-king.json
```
