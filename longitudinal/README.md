# What does a player repeat at the same position?

A player’s earlier choices helped predict White’s fourth move. They were available for **28.64%** of the first visits in the April 2014 test. Most of the improvement on those returns was already available by looking up the player’s most frequent move.

## A test on later games

The March archive supplied the counts. We kept them fixed throughout April. The [378 opening records](evidence/boards.json) use full Forsyth–Edwards Notation (FEN), including the halfmove clock. Ignoring that clock leaves 343 distinct boards. We counted each White account’s first April visit to each full FEN. In total, 12,936 White accounts contributed 87,963 visits.

The ordinary table counted everyone’s March moves at each position, including the same account’s moves at ordinary weight. The [personal rule](memory_rule.py) gave more weight to the same player’s previous answers. Each percentage below is the share of actual moves that matched the top prediction.

| March history at that position | April visits | Ordinary table | Personal rule |
|---|---:|---:|---:|
| None | 62,771 | 41.94% | 41.94% |
| One answer | 10,599 | 42.82% | 60.43% |
| Two or more | 14,593 | 46.57% | 72.90% |
| **All first visits** | **87,963** | **42.82%** | **49.31%** |

The [primary comparison](VALIDATION-PLAN.md) scored the probability assigned to the move actually played. Average log loss fell from 2.3820 to 2.1984 bits per move. The paired change was **−0.1835 bits** with a 95% interval from −0.1930 to −0.1741, accounting for games that shared an account in either colour. Giving every White account equal weight changed the estimate to −0.1280 bits. The [earlier February comparison](evidence/simple.json) was exploratory.

The [25,192 returns](evidence/validation.json) came from 4,980 White accounts. Copying the latest answer matched 65.97%. Copying the most frequent answer matched 16,891 moves (67.05%), close to the personal rule’s 17,043 (67.65%). With exactly one previous answer, copying it matched 6,413 of 10,599 moves (60.51%) and the personal rule matched 6,405.

Across all 87,963 visits, the ordinary table matched 37,663 moves and the personal rule matched 43,372. Copying the most frequent answer on returns and using the ordinary table elsewhere would match 43,220. That simple lookup accounts for 5,557 of the 5,709 additional matches.

## When the moves leading up to the position differ

In [February](evidence/nearby.json), only 2,727 of 78,110 first visits allowed a direct comparison between two earlier answers by the same player. One came from the same position reached by another move order. The other came from the same first five half-moves followed by a different Black reply. Both answers had to be legal in both positions. The same-position answer matched 1,578 times (57.87%) and the same-start answer matched 1,032 times (37.84%). Both could match.

A separate [exploratory check](evidence/forks.json) followed the game one turn further. Of 78,028 first visits, White repeated a previous fourth move in 16,451. In 7,781 cases Black then gave a reply unseen in the January examples and both games had a fifth White move. The old fifth move was still legal in 6,810 cases. White repeated it in 2,057. This check used UTC start dates. The forecasts used archive months, which differ near month boundaries.

## Implications for OpenChessCoach

In a finished game, look up a previous choice by verified account, side and exact position. If the player repeated it, check the opponent’s actual reply before offering a comparison. Ask what changed and let the player try a move and a reply. Verify the chess on each board separately. With no useful comparison, review the game on its own.

These selected openings tell us little about later play. A repeated move may be sound, and a changed move may have many explanations. No one received a lesson in these studies. They cannot establish intent, retention, transfer or the benefit of showing an earlier game.

[Methods, source credits and replay instructions](REPLAY.md)
