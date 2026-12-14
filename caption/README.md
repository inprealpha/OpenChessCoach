# What changes on the board?

**Recommend the compact rule set when a short comment needs to explain a concrete difference.** It finds one in 332 of 1,442 test moments. In the rest, use the existing feedback. The broader experiment reaches more positions, but its weakest observations can be incidental to the decision.

In one test position Black chose d5 instead of Bg7. White could answer either move with Nxf6+. Only Bg7 lets Black take the knight back immediately. The compact comment says **“Bg7 lets you take back if the e4 knight takes on f6.”** It makes no claim that White has to capture or that Black wins material.

The first three examples are compact outputs. The final row is a case where a superficially attractive explanation says nothing about the choice. The three numbers identify a study player number, game number and ply in `captions.csv`.

| Example | Played → alternative | First comment |
|---|---|---|
| 16 / 7 / 40 | d5 → Bg7 | Bg7 lets you take back if the e4 knight takes on f6. |
| 16 / 5 / 25 | Bd2 → Nc3 | Nc3 blocks their bishop’s path to your pawn on b2. |
| 16 / 5 / 27 | Bc3 → Nc3 | Nc3 clears b1 for your rook on a1. |
| 23 / 3 / 17 | a3 → Nf4 | No caption. Both saved lines continue Bxc3+ bxc3. |

## How much coverage survives?

The shared picker screened 192 games from 16 development accounts and 384 games from 32 other focal accounts. It selected 732 moments in 175 development games and 1,442 in 353 test games. Counts retain repeated positions. Seven distinct FEN strings appeared in both sets, accounting for 14 test moments. Results measure coverage and mechanical correctness. They do not establish learning, explanatory relevance or search accuracy.

| Method | Development | Test |
|---|---:|---:|
| Name any saved reply | 728 (99.5%) | 1,437 (99.7%) |
| Reply checks, captures or promotes | 387 (52.9%) | 715 (49.6%) |
| Either that reply or the better move checks, captures or promotes | 480 (65.6%) | 929 (64.4%) |
| A tactical tag for either move¹ | 307 (41.9%) | 539 (37.4%) |
| Broad probe, direct contrast only | 227 (31.0%) | 451 (31.3%) |
| Broad probe, including other verified line facts | 443 (60.5%) | 922 (63.9%) |
| Broad probe, also including geometry | 588 (80.3%) | 1,148 (79.6%) |
| Two existing caption rules² | 20 (2.7%) | 32 (2.2%) |
| Compact candidate alone | 156 (21.3%) | 332 (23.0%) |
| Two existing rules plus compact candidate | 170 (23.2%) | 363 (25.2%) |

¹ Selected `moveFacts` tags are `leaves`, `attacks`, `double-attack`, `stops-guarding`, `skewer` and `pinned-attackers`.  
² The snapshot in `src/caption.ts` handles exchanges and double attacks. Other product handlers and existing prose are outside this count.

**The broad probe was frozen before the test audit.** It prefers the top reply on the next graded position, falling back to the played candidate’s continuation. It checks at most four half-moves on the played branch and three on the better branch. Even when both heads were quiet, 216 of 510 test moments had a direct contrast or line fact. Without the next graded position, the direct and line total falls from 922 to 740. Geometry alone adds 226 test captions, including 215 square observations and 11 castling observations. “From c8, your rook covers c4” is verifiable but may miss why the move mattered. The broad function abstained 294 times.

**The compact candidate is a subsequent design using the same data.** Its numbers are descriptive, with no second untouched holdout. It follows the application’s displayed option order, preferring the played candidate’s saved continuation. The 80-line helper checks both branches for draws using prior game positions. It omits static geometry and skips involved castling, promotion, en passant and terminal prefixes. Its test outputs comprise 69 changed recaptures, 67 newly capturable replies, 75 immediate captures avoided, 10 interpositions, 30 replies losing check and 81 clearances used by the next saved move. Coverage was 104/543 inaccuracies, 84/360 mistakes and 144/539 blunders. It applied at least once in 212/384 games. There were 31 games with no selected moments.

## Failure checks

- **An omitted reply can still be legal.** The broad probe could legally replay the identical reply after the alternative in 1,019 of 1,437 cases. In 93 of 216 checks it still gave check. In 112 of 586 captures, the same capture still took a stationary piece of the same type with the same yes/no recapture status.
- **Clearance can be shared.** Both d3 and d4 clear d2 for a bishop on c1. The compact rule requires the played move to leave the blocking piece in place and the saved alternative to use the vacated square.
- **An engine continuation can outlast the game.** The frozen independent checker verified 1,147 of 1,148 broad test captions before flagging one raw line. Qxf3+ Kxf3 Ke7 continues after bare kings. The probe already truncated that line. A separate diagnostic removed the unused Ke7 and verified the unchanged caption “After Ke6, Qxc3 takes your queen. You can’t take back.” The table includes this row. The frozen check’s exception is retained for inspection.
- **A two-grade input lacks full repetition history.** The broad probe cannot catch every hypothetical threefold draw. The compact helper takes the game history. Independent python-chess replay checked all 156 development and 332 test compact short comments. Eight synthetic and position-based tests cover the helper, including pinned defenders, shared clearance, stale roots, missing replies and draw boundaries.
- **Length is only a proxy.** Broad test captions had a median of 47 characters and a maximum of 62. Both prototypes fit a two-line word-wrap estimate at 260 px with 15 px Open Sans Regular. This was a font measurement. No product screen was tested here.

## Reproduce without an engine or a network connection

Use [OpenChessCoach at `992c048`](https://github.com/inprealpha/OpenChessCoach/tree/992c0481cd344c590e56a1692b4985f7225dc946) with its lockfile dependencies installed, Node 24, Python 3.12 with `chess` 1.11.2 and Pillow, Open Sans Regular, and GNU `sha256sum`. If needed, set `CAPTION_FONT` to the font path. Run the following from this directory.

```sh
bash reproduce.sh /path/to/OpenChessCoach
```

The script copies the experiment to a temporary directory, type-checks and tests the compact helper, reconstructs both sets of results from `positions.jsonl.gz`, compares four output hashes, and replays the claims independently. An expected exception in the frozen broad audit is checked against the exact input and followed by the separate diagnostic. The final line gives the location of all output files.

- `captions.csv` lists every selected moment, including abstentions, and the short and expanded comments.
- `positions.jsonl.gz` holds player and game ordinals, grade, band, position, limited candidate prefixes and up to five prior positions relevant to a possible repetition. It contains no game IDs, account names, exact ratings, dates or PGNs. The snapshot includes the selected moments. It reproduces coverage on those moments, not the prior engine analysis or game selection.
- `src/probe.ts` contains the frozen broad rules with checkout-relative imports adapted to the shared package. `src/reply-note.ts` and `src/reply-note.test.ts` are the subsequent compact candidate and tests. `src/score.ts` supplies only the fields the experiment reads. The project caption baseline is included under the project’s GPL-3.0-or-later license.

The source is the [repeat-player sample](../selection/METHODS.md#sampling). The [provenance note](../PROVENANCE.md) explains how the public games overlap other chapters. Names are omitted. The ordinals and positions can still be linked to the source. Run the bundled script on a disposable checkout. The broad probe and its documented exception remain frozen.
