# A legal answer can lose a queen

Black takes the knight on c3 with check. **Could the king stay on e1?** You can block with **Qd2**, but **…Bxd2+** wins the queen. You can also take the bishop with **bxc3**. The answer to the rules question is yes either way. Which move should a coach put in front of a player who asks for help?

[Try the block](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/3?view=score) · [Try the capture](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/4?view=score) · [How to get the offer](../TRY.md) · [Reproduce the study](REPLAY.md)

**What shipped in the PRs.** Enumerate the legal answers. If there are several, use the first one that appears in the analysis already attached to this reply position. If no such move exists, keep the original example. Show one proof of the claim alongside the player's own attempt and the actual game. When the proof is the game reply, let that move do both jobs. Still credit every legal non-king answer. No extra engine search, Maia inference, Coach call, practice write or new stored field.

In the example, a player who blocks has answered the question correctly. The board can still warn that the bishop can take the queen. We check that capture against the legal replies. If the player can take back, we show the exchange. **5.Qd2 Bxd2+ 6.Kxd2** gives up the queen for a bishop. On two other boards, **…Qxg3+ hxg3** and **Qxe6+ Kxe6** demonstrate the opposite danger. The attacker could take the blocker but then lose a queen. After **…Bxd2+**, we check the new position again. In this line the king must move. A second check on another board may still allow a block. None of this requires interpreting the player's intention.

The choice of example applies to the question about **staying put** in Review and the return to that question through Practice. It does not change what the player may try, how any position is graded, the three other questions or the authored exercise bank.

## Which cases can change?

We took 6,144 account slots across two months of rated standard Lichess games. Of those, 3,608 supplied six complete games and 2,427 could ask this question about a check they gave in the first game. In 2,409 we could find a check by that player again in the next five games. We took the first matching check in the first qualifying later game.

| Sample | Drawn | Six games | First question | Return | King can stay | Several ways |
|---|---:|---:|---:|---:|---:|---:|
| January 2013 A | 2,048 | 1,227 | 828 | 821 | 587 | 358 |
| January 2013 B | 2,048 | 1,207 | 806 | 800 | 572 | 365 |
| December 2013 | 2,048 | 1,174 | 793 | 788 | 578 | 378 |
| Total | 6,144 | 3,608 | 2,427 | 2,409 | 1,737 | **1,101** |

672 returns had no non-king answer, 636 had exactly one. Only the remaining 1,101 boards can benefit from choosing a different example. On 695 of them the depth 14 rule changed the named move. We do not know how often a player actually saves the question, opens that board, misses or requests help. The counts describe opportunities.

## Replaying the decision

On each of the 1,737 boards with at least one way to leave the king where it is, python-chess independently checked the history and all legal moves. We scored **7,353 legal replies** at each of three budgets with Stockfish 17.1. Each search used one root move and fresh state, with the actual preceding moves. We applied the application's grading rules relative to the highest score over **all** legal replies, including king moves. A **costly** example means Mistake or Blunder under that test. A **preventable** one has a non-king alternative that escapes those two grades. Sound means Best or Good. A fall means −200 cp or worse when a non-king move scores at least −50 cp. These are practical thresholds and search estimates.

Results below concern only the **1,101 boards with a choice**. The primary reference is 65,536 nodes per legal reply. The last column uses 16,384. All methods receive the same boards, including positions with no next move recorded.

| Move named after help or “No such move” | Costly | Preventable | Sound | Falls | Costly at 16k |
|---|---:|---:|---:|---:|---:|
| First in legal order | 427 | 357 | 552 | 142 | 421 |
| Recorded reply if it qualifies, else first | 193 | 123 | 829 | 27 | 184 |
| Captures first, then cheapest mover | 297 | 227 | 702 | 79 | 304 |
| Most likely qualifying move per Maia-3 | 109 | 39 | 927 | 11 | 113 |
| Search each qualifying move at 2,048 nodes | 75 | 5 | 975 | 1 | 82 |
| Use only top move from Review, depth 10 | 128 | 58 | 935 | 15 | 124 |
| Use up to five from Review, depth 10 | 79 | 9 | 978 | 2 | 85 |
| Use only top move from Review, depth 14 | 127 | 57 | 943 | 16 | 124 |
| **Use up to five from Review, depth 14** | **77** | **7** | **984** | **1** | **83** |

Choosing uniformly among qualifying moves would yield **465.8** costly examples in expectation at 65,536 nodes. The 70 positions in which every qualifying move is costly limit the best possible result here. If we include positions with only one example, 149 further examples are costly regardless of selection. Over all 1,737 positives, the total falls from **576 to 226**. Spread over all 2,409 returns, that is 239.1 versus 93.8 per 1,000, assuming an example is always requested where possible.

| Block | First | List at depth 14 | Prevented | Introduced | Fallback |
|---|---:|---:|---:|---:|---:|
| January A | 136 | 23 | 113 | 0 | 3 |
| January B | 141 | 26 | 115 | 0 | 5 |
| December | 150 | 28 | 123 | 1 | 10 |

Of the 351 preventions, 330 became Best or Good and 21 became Inaccuracies. 323 preventions held at both budgets. Looking below the first candidate made a difference. The first qualifying answer appeared below rank one 210 times. Going past the top candidate prevented another 51 costly examples and introduced one. Among 695 changed choices, 652 had a higher mate-aware reference score, seven tied and **36 were lower**. A single new grade crossing can obscure smaller degradations.

## Measuring the screen changed the implementation

The first revision improved the sentence and the highlighted squares. An independent review found a flaw in our measure. The replay strip used to show alternatives first, then the game line. Whenever the text named the reply actually played, a second, different example could be the first button. On **360 boards**, an acceptable named example sat behind a costly alternative.

We reconstructed the controls on the initial diagram after help or a negative answer, with no attempted piece move. These are post hoc counts using the depth 14 list. The first button means the first move after Start. The last two columns consider displayed non-king answers, including the real reply where it qualifies. The next move of the continuation and unrelated king moves are outside these counts.

| Version | Costly named | Costly first button | First differs from name | Any costly shown | Any sound shown | At least two sound |
|---|---:|---:|---:|---:|---:|---:|
| Original, legal order | 427 | 553 | 274 | 690 | 941 | 341 |
| Improve sentence, keep two examples | 77 | 437 | 613 | 639 | 988 | 362 |
| **Show one example and retain the game** | **77** | **77** | **0** | **138** | **984** | **144** |

There is a trade-off. Fewer answers are offered side by side, including some good ones. We chose one clear answer for a yes-or-no question. Trying a move still adds the player's attempt to the comparison. If the actual game includes a losing move it remains available. We have not measured where people tap or whether they copy a bad move. A replay in a familiar game is also [particularly easy to solve from the game itself](../escape-audit/README.md).

## What we rejected and where the rule fails

- **Simple piece values.** Three separate language-model readers voted blind on 24 early disagreements between the first legal example and the cheap rule. By item majority, the cheap rule won 17–3 for ease of seeing the answer, with four ties, and 19–3 for what to show, with two ties. It still missed the [quantitative gate](DECISION.md) in every block. On [item 17](cards.md), the choices Qb5 and b5 both lose badly. A third block, Bd7, scores +90 cp. This is an example of the problem with the offered choices. The readers never compared the shipped rule. Their votes are neither independent players nor a learning study.
- **Playing the game reply.** There were 859 non-king replies, 225 king replies and 17 missing replies on the choice boards. In those three groups the final rule named 11, 60 and six costly moves. It chose 390 captures, five costly, and 711 blocks, 72 costly. A capture alone cannot settle the question.
- **Adding inference.** Maia-3 5M at 1500 against 1500 used 1,101 calls. The shallow rule evaluated 3,710 non-king moves on the choice boards, about 7.55 million nodes. The two extra costly examples in the depth 14 result compared with shallow search do not establish equivalence or a ranking between engines. The app can reuse work it already does. For this experiment we regenerated 700 unique January positions and 367 December positions per depth, with single-thread Stockfish 18 Lite. Live desktop threading, earlier hash state, existing saved Reviews and settings can change the list. The reference and the list share an engine family.
- **No reply to look up.** Of 18 fallbacks at depth 14, 17 had no recorded reply. Five of the seven preventable failures were at such endings. In zero-based row 228 of [December](december.json), the original fallback permits mate in five and another block scores level. In row 70 the fourth candidate scored −61 cp versus −26 for the original and +61 for the best king move. That change alone crossed into Mistake at both budgets. A legal proof is never a promise that the king ought to stay.

The [January plan](PROTOCOL.md) predates the outcomes. The [worksheet](WORKSHEET.md), [December extension](DECEMBER.md) and [reuse rule](REUSE.md) record the actual order of exploration. The last rule followed the January results. December excluded the January selection pool as learners. Positions, games and opponents can recur. Accounts can represent the same person. The later display audit used the same data. See [replay instructions](REPLAY.md) for raw arrays, scripts, source versions and checks.

**What to measure with players.** On a new board, first ask which defenses are legal. Then ask which they would play and what comes next. Include one check best met by a king move even though a block works. A coach who improves the first answer but harms the second has taught an overgeneralization. Record the first unaided decision, help, exits, timing and later transfer separately. A comparison with unmodified replay and shuffled unseen boards could test that risk. We have no such player outcomes here.
