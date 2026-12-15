# Choosing the next check for “Could the king stay put?”

**The predefined comparison favors the first check with a legal king move when the selected move does not fit.** In both test months, this more than halved first returns where every legal move worked. More accounts would encounter both answers in later games. It cost about 5% more candidate inspections. Requiring at least two legal replies as well cut forced boards more sharply, but fewer players encountered both answers.

The [frozen decision rule](PROTOCOL.md) was “Recommend a general replacement only if board quality improves without losses in answer contrast or diversity in either available month. Include costs in that judgment.” We applied it to each full monthly sample. In both samples, preferring a legal king move reduced the counts of forced boards and boards where every legal move worked. It increased mixed boards, first and five-game contrasts, and answer diversity. Individual accounts could lose a contrast. No learning outcome was measured.

### Release decision

Scoresheet still favors the player’s chosen decision and then the earliest applicable move. The alternate rule clears the comparison above on each full sample, and is worth testing. The target it improves is the composition of an exercise set. A board on which every legal reply works can still demand a hard-to-find block. An answer of “No such move” and an illegal move can both be wrong. The more informative teaching event may be showing a move by the king in the game and letting the player find the block that was also available. We did not count that event.

Among 980 returning accounts below 1500, the change added one first contrast overall. One month saw more forced boards. Keep this hypothesis separate from a claim about which move a learner should see. The next comparison should assign the two rules only when they select different positions, then compare delayed, unaided results on a common set of new positions. Keep the answer balance fixed and count whether players who said yes could actually show the move.

## What is being compared

The player has saved one question. An eligible move they select always takes priority. When it does not fit, **earliest** chooses their first eligible check in this game. **King** prefers the first where the defender can move the king. **King + two** additionally requires two or more legal replies in total. Both preferences revert to earliest if necessary. They can change the board within a game but cannot create a return.

A correct move must answer check without moving the king. If that is impossible, the correct answer is “none”. **All** counts boards where every legal move succeeds. **Forced** means exactly one legal move, which can succeed or fail. **Either** counts boards meeting one or both conditions. A **mixed board** has legal moves that succeed and legal moves that fail. A **contrast** occurs when the yes/no answer differs from that on the original board. **Both later** counts accounts that encounter both answers in the later games alone.

Some differences follow from the rules. A king move always fails this prompt. King can only replace a board where every legal move succeeds. King + two can change a board only if every move works or only one is legal. A replacement always has at least two legal moves, including a king move. Both preserve every mixed board selected by earliest. How often they find replacements, which answers players would see, and how far they must look depend on the games.

## Two held-out months

We sampled 4,096 accounts in each September. In 2014, 2,474 had six games, 1,659 had an anchor in game one and **1,646** had a return in the next five. In 2015 the counts were 3,004, 1,947 and **1,925**. Each cell counts returning accounts. Board properties refer to the first return.

| September | Rule | All | Forced | Either | Mixed board | First check changed | Contrast on first | Any in five | Both later |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2014 | Earliest | 125 | 162 | 254 | 1,055 | 0 | 656 | 1,206 | 1,017 |
| 2014 | King | 53 | 157 | 193 | 1,105 | 72 | 660 | 1,230 | 1,051 |
| 2014 | King + two | 59 | 72 | 112 | 1,152 | 142 | 643 | 1,186 | 985 |
| 2015 | Earliest | 151 | 175 | 295 | 1,260 | 0 | 753 | 1,387 | 1,153 |
| 2015 | King | 71 | 170 | 226 | 1,305 | 80 | 768 | 1,429 | 1,202 |
| 2015 | King + two | 78 | 74 | 135 | 1,356 | 160 | 752 | 1,350 | 1,105 |

With an ineligible cursor, **King would change the first offered check for 72 of 1,646 returning accounts (4.37%) in 2014 and 80 of 1,925 (4.16%) in 2015**. King + two would change it for 142 (8.63%) and 160 (8.31%). These rates are conditional on a return and on automatic selection.

King’s small net advantage on the first return came entirely from **yes → no** changes. Among players starting with “no”, it removed nine first contrasts in 2014 and ten in 2015. It cannot turn a “no” board into a “yes” board because all legal replies on a “no” board already move the king.

### Paired changes and cost

The first two pairs count contrasts gained / lost against earliest for the same accounts. The third counts forced first boards added / removed. The last three columns cover all 5,704 matched later games in 2014 and 6,536 in 2015. Reversion means the preference was unavailable, so the earliest check stood. An inspection counts one eligible check examined through success or exhaustion. Earliest takes one per match. These are search counts, with no estimate of runtime.

| September | Rule | First return | Within five | Forced boards | Choices changed | Reversions | Inspections per match |
|---|---|---:|---:|---:|---:|---:|---:|
| 2014 | King | 13 / 9 | 27 / 3 | 5 / 10 | 266 | 183 | 1.056 |
| 2014 | King + two | 24 / 37 | 25 / 45 | 0 / 90 | 521 | 384 | 1.129 |
| 2015 | King | 25 / 10 | 44 / 2 | 7 / 12 | 284 | 228 | 1.052 |
| 2015 | King + two | 36 / 37 | 32 / 69 | 0 / 101 | 581 | 453 | 1.124 |

All three simulated rules honored every eligible explicit choice tested, 20,197 in 2014 and 22,530 in 2015. Every scored history parsed. The rules library’s first legal move succeeded on 54.9%, 52.6% and 54.6% of first returns in 2014 for Earliest, King and King + two, respectively. In 2015 those rates were 57.0%, 54.5% and 56.4%. A uniform legal move would average 42.1%, 39.3% and 40.9% in 2014 and 43.4%, 40.5% and 42.1% in 2015. Neither strategy tries “none”.

### First rating below 1500

Of 626 complete histories in 2014 and 919 in 2015, 396 and 599 had an anchor. Among the **392** and **588** returning accounts, King barely changed first contrasts. It introduced three forced first boards and removed none in the 2015 subgroup. Both months still showed more mixed boards and more five-game contrasts with King.

| September | Rule | All | Forced | Either | Mixed board | First check changed | Contrast on first | Any in five | Both later |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2014 | Earliest | 22 | 33 | 47 | 255 | 0 | 151 | 276 | 228 |
| 2014 | King | 4 | 31 | 32 | 267 | 18 | 151 | 283 | 241 |
| 2014 | King + two | 5 | 16 | 18 | 272 | 29 | 145 | 272 | 230 |
| 2015 | Earliest | 44 | 48 | 87 | 388 | 0 | 230 | 421 | 340 |
| 2015 | King | 23 | 51 | 70 | 402 | 21 | 231 | 434 | 360 |
| 2015 | King + two | 25 | 22 | 42 | 415 | 45 | 228 | 406 | 330 |

### Separate check for unclaimed draws

The historical matcher stopped scanning at the third occurrence of a position or after 100 halfmoves without a pawn move or capture. A game can continue without a draw claim. After freezing the protocol, we added a diagnostic for recorded continuations, excluding the claimable positions themselves and stopping at fivefold repetition, 150 halfmoves or another automatic end.

Of 10,769 decoded account-games in 2014 and 12,739 in 2015, 96 and 89 continued after a third occurrence. In all of these cases the first claimable point was a repetition. A later live check by the sampled player appeared in 23 and 32 of those histories, of which two and five lacked an earlier own check. These are possible extra choices. This diagnostic leaves the historical comparison unchanged and does not measure the effect of rerunning a newer matcher.

For measurements of time spent in the selection code, see [the offline matcher benchmark](../king-cost/README.md).

## Scope and reproduction

The study uses disjoint account samples from two Lichess rated standard archives. The [September 2014](https://database.lichess.org/standard/lichess_db_standard_rated_2014-09.pgn.zst) and [September 2015](https://database.lichess.org/standard/lichess_db_standard_rated_2015-09.pgn.zst) files are from Lichess contributors under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). [Archive checksums](https://database.lichess.org/standard/sha256sums.txt) are checked before indexing. Both months are outside the January 2013 data used to propose the rules. Earlier players and positions can recur, and two sampled players can share a game.

A complete window consists of an account’s first six untied game starts in the month after filtering. Game one supplies the earliest eligible check. Without that anchor, no later games are scored. The first return is the first later game with a match. The five-game comparison includes that return. A player may finish the window in one day. The lower-rating split uses the first game’s rating. Neither a historical rating nor frequent play identifies a beginner. The complete-window condition favors active accounts.

We used the historical [OpenChessCoach snapshot bb18e3b](https://github.com/inprealpha/OpenChessCoach/tree/bb18e3be207201250e967462b7b4f3507d0c7429). The program replays moves, confirms anchor prompts through `questionsFor`, checks explicit moves through `matchInGame` and compares accepted answers with legal non-king moves. No chess engine runs. We did not measure how often the recorded reply moved the king even though another piece could legally answer the check. The availability of an alternative alone cannot show whether a player overlooked it. The study assumes a saved question and an ineligible cursor. It cannot establish what players would select, whether they would open a prompt, how difficult a board feels, or what anyone would learn.

To reproduce, use Node 24.22.3, zstd 1.5.7, Python 3 and the project dependencies installed from the pinned lockfile. With PROJECT pointing to the checkout and ARCHIVES to the directory containing the two compressed files, run from this directory.

```sh
for month in 2014-09 2015-09; do
  node --max-old-space-size=1800 test.mjs "$PROJECT" "$month" \
    "$ARCHIVES/lichess_db_standard_rated_$month.pgn.zst" > "rebuilt-$month.json"
  cmp "$month.json" "rebuilt-$month.json"
done
python3 verify.py 2014-09.json 2015-09.json
```

Alternatively, on Linux with Git, tar, curl and enough free tmpfs space, replace the node invocation with `python3 fetch.py "$PROJECT" "$month" > "rebuilt-$month.json"`. It reads the pinned source from Git and downloads one archive into a temporary directory in /dev/shm. No player names, sites, moves or positions are written to the aggregate files. The [2014 counts](2014-09.json) and [2015 counts](2015-09.json) include input hashes, filters, paired additions and removals versus earliest and the full lower-rating subsample.
