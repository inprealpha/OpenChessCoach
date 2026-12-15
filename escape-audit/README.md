# The king moved. Did it have to?

**On one in five first returns, the defender moved the king despite having another legal reply.** Using the earliest eligible check, this happened on 348 of 1,647 boards in September 2014 and 408 of 1,926 in September 2015. Among recorded king moves alone, that is **348/794 (43.8%)** and **408/897 (45.5%)**. The king move could still be the best defense.

Preferring checks with a legal king move added 18 such cases each month. Preferring checks actually answered by the king added 217 and 226. This also produced more boards with a single legal move and required examining about 50% more checks.

## Can the player copy the reply?

Assume the player saved **“Could the king stay put?”** They gave check. To answer **yes**, show a legal defense by another piece. For **no**, choose “no such move”. With perfect recall, the player could **echo** the opponent’s reply. Copy a non-king move and answer “no such move” if the king moved. Missing replies go unscored.

The earliest eligible check in game one is the **anchor**. The **first return** is the first of the next five games with an eligible check. An eligible explicit choice always wins. Otherwise **Earliest** takes the first check that fits, **Legal** prefers the first allowing a king move, and **Played** prefers the first answered by the king. Both simulated preferences revert to Earliest when necessary.

**Other** is a non-king reply. The king columns split recorded king moves by whether another piece could answer. **King, yes** is where echo fails. Missing replies also split by yes and no. White and Black give **King, yes** over all recorded king moves by that defending color. Anchor rows include all anchors. Rule rows count first returns. Below 1500 uses the checking player’s first rating.

| Sample | Board | Other | King, yes | King, no | Missing yes + no | Echo correct | White | Black |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2014 all | Anchor | 796 | 344 | 464 | 42 + 14 | 1,260/1,604 | 178/408 | 166/400 |
| 2014 all | Earliest | 812 | 348 | 446 | 20 + 21 | 1,258/1,606 | 174/373 | 174/421 |
| 2014 all | Legal | 770 | 366 | 467 | 22 + 22 | 1,237/1,603 | 183/396 | 183/437 |
| 2014 all | Played | 360 | 565 | 681 | 20 + 21 | 1,041/1,606 | 290/621 | 275/625 |
| 2014 below 1500 | Anchor | 202 | 83 | 104 | 5 + 2 | 306/389 | 50/98 | 33/89 |
| 2014 below 1500 | Earliest | 202 | 73 | 111 | 2 + 4 | 313/386 | 32/87 | 41/97 |
| 2014 below 1500 | Legal | 193 | 75 | 117 | 3 + 4 | 310/385 | 33/92 | 42/100 |
| 2014 below 1500 | Played | 85 | 131 | 170 | 2 + 4 | 255/386 | 63/154 | 68/147 |
| 2015 all | Anchor | 972 | 388 | 528 | 32 + 28 | 1,500/1,888 | 191/438 | 197/478 |
| 2015 all | Earliest | 975 | 408 | 489 | 29 + 25 | 1,464/1,872 | 219/447 | 189/450 |
| 2015 all | Legal | 922 | 426 | 524 | 29 + 25 | 1,446/1,872 | 226/473 | 200/477 |
| 2015 all | Played | 464 | 634 | 774 | 29 + 25 | 1,238/1,872 | 333/687 | 301/721 |
| 2015 below 1500 | Anchor | 310 | 111 | 162 | 10 + 7 | 472/583 | 53/133 | 58/140 |
| 2015 below 1500 | Earliest | 306 | 120 | 151 | 6 + 6 | 457/577 | 62/136 | 58/135 |
| 2015 below 1500 | Legal | 291 | 128 | 158 | 6 + 6 | 449/577 | 63/139 | 65/147 |
| 2015 below 1500 | Played | 149 | 191 | 237 | 6 + 6 | 386/577 | 87/193 | 104/235 |

Exactly one non-king reply worked in 180 of the 348 Earliest cases in 2014 and 211 of 408 in 2015. The fraction with an alternative among recorded king moves was higher for White than Black on Earliest first returns in both full samples. Below 1500 the direction differed by month. At the anchors of returning accounts, the fractions across colors were 342/801 and 386/909.

Echo succeeded on **78.3% and 78.2%** of recorded first replies under Earliest, **77.2% both months** under Legal, and **64.8% and 66.1%** under Played.

## What changes across games?

**None** and **First legal** show success on all first returns from always answering “no such move” or submitting the first move enumerated by the rules library. A **forced** board has one legal move. A **mixed** board allows king and non-king moves. A **contrast** differs from the anchor’s yes/no answer on first return or at least once in five games. The last two columns count accounts with both answers in later games alone and accounts where echo fails at least once in those games.

| Sample | Rule | None | First legal | Forced | Mixed | First contrast | Any contrast | Both later | Echo fails in five |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2014 all | Earliest | 28.4% | 54.8% | 162 | 1,055 | 658 | 1,208 | 1,018 | 898 |
| 2014 all | Legal | 29.7% | 52.6% | 157 | 1,105 | 662 | 1,232 | 1,052 | 935 |
| 2014 all | Played | 42.6% | 41.1% | 217 | 877 | 771 | 1,396 | 1,226 | 1,200 |
| 2014 below 1500 | Earliest | 29.3% | 56.9% | 33 | 255 | 151 | 276 | 228 | 188 |
| 2014 below 1500 | Legal | 30.9% | 54.1% | 31 | 267 | 151 | 283 | 241 | 197 |
| 2014 below 1500 | Played | 44.4% | 41.6% | 46 | 211 | 182 | 328 | 288 | 275 |
| 2015 all | Earliest | 26.7% | 57.0% | 174 | 1,261 | 755 | 1,390 | 1,156 | 1,059 |
| 2015 all | Legal | 28.5% | 54.5% | 169 | 1,306 | 770 | 1,432 | 1,205 | 1,091 |
| 2015 all | Played | 41.5% | 42.3% | 227 | 1,043 | 888 | 1,621 | 1,416 | 1,386 |
| 2015 below 1500 | Earliest | 26.7% | 57.6% | 48 | 388 | 231 | 422 | 341 | 308 |
| 2015 below 1500 | Legal | 27.8% | 56.2% | 51 | 402 | 232 | 435 | 361 | 320 |
| 2015 below 1500 | Played | 41.3% | 42.6% | 73 | 320 | 273 | 498 | 428 | 429 |

Compared with Legal, Played added 199 and 208 first returns where echo failed. Over five games, 265 and 295 additional accounts had at least one such case. Played also removed 228 and 263 mixed first boards and added 60 and 58 forced ones. Below 1500, Played again supplied more contrasts and more forced first boards.

## Does the selection rule reveal the answer?

The first three fractions give yes answers among first returns meeting the preference, the subset changed from Earliest, and fallbacks. The next two columns pair contrast gains and losses against Earliest. Inspection costs cover all matched games. Earliest inspects one check per match.

| Sample | Rule | Met | Changed | Fallback | First gained / lost | Any gained / lost | Checks per game |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2014 all | Legal | 1,105/1,594 | 50/72 | 53/53 | 13 / 9 | 27 / 3 | 1.056 |
| 2014 all | Played | 565/1,246 | 217/452 | 380/401 | 174 / 61 | 211 / 23 | 1.490 |
| 2014 below 1500 | Legal | 267/388 | 12/18 | 4/4 | 3 / 3 | 8 / 1 | 1.064 |
| 2014 below 1500 | Played | 131/301 | 58/117 | 87/91 | 45 / 14 | 58 / 6 | 1.541 |
| 2015 all | Legal | 1,306/1,855 | 45/80 | 71/71 | 25 / 10 | 44 / 2 | 1.052 |
| 2015 all | Played | 634/1,408 | 226/511 | 493/518 | 209 / 76 | 250 / 19 | 1.496 |
| 2015 below 1500 | Legal | 402/566 | 14/21 | 23/23 | 4 / 3 | 13 / 0 | 1.051 |
| 2015 below 1500 | Played | 191/428 | 71/157 | 155/161 | 64 / 22 | 80 / 4 | 1.530 |

Neither preference tests for a non-king answer. With Played, **45.3% and 45.0%** of preferred boards allowed one. A player who could recognize a fallback would know more. Every Legal fallback is yes. For Played, **94.8% and 95.2%** of fallbacks were yes. All exceptions lacked a recorded reply. Guessing yes still leaves a legal move to find.

Played can switch only away from a recorded non-king reply. A king reply already qualifies, and a missing reply ends the record. Earliest and Played therefore have equal echo denominators. A switch can only change yes to no, gaining a contrast for an anchor of yes or losing one for an anchor of no.

## Sample and checks

The [protocol](PROTOCOL.md) preceded the new measurements. We reused the [earlier study’s sampler](../king-return/README.md) and the same 4,096 accounts per month. In 2014, 2,474 had six qualifying starts, 1,660 had an anchor and **1,647** returned across **5,709** matched games. In 2015 the counts were 3,004, 1,948, **1,926** and **6,545**. Of the returning accounts, **392** and **589** were below 1500. These are active players. A rating alone cannot identify beginners. Accounts are disjoint across months but can share games. The study measures available positions. We have no observations of recall, question selection or learning.

The updated matcher skips positions where a draw could be claimed and can resume afterward. Each month gained one anchor and one returning account. Reinstating the old cutoff reproduced the earlier counts for both rules and rating groups. The Python chess library independently replayed all 23,518 scored games, counting each sampled player separately, and agreed on 46,541 prompts, their legal moves and recorded replies. The app assessed all 166,005 legal moves. All 42,933 eligible later checks took priority when selected explicitly. No engine ran.

## Reproduce

[September 2014](https://database.lichess.org/standard/lichess_db_standard_rated_2014-09.pgn.zst) and [September 2015](https://database.lichess.org/standard/lichess_db_standard_rated_2015-09.pgn.zst) are Lichess contributor archives under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The runner checks their [SHA-256 digests](https://database.lichess.org/standard/sha256sums.txt). [2014 counts](2014-09.json) and [2015 counts](2015-09.json) include the results for all matched games, paired changes and source hashes.

Set `PROJECT` to the [OpenChessCoach checkout](https://github.com/inprealpha/OpenChessCoach/tree/c492a86edfe775454a7909daddbdea615b5893d3) with dependencies installed from its lockfile. Use Node 24.22.3, zstd 1.5.7 and Python 3. The Linux helper also uses Git, tar, curl and temporary space in `/dev/shm`. It reads the pinned Git tree and downloads the reference library and one archive at a time.

```sh
set -e
for month in 2014-09 2015-09; do
  python3 fetch.py "$PROJECT" "$month" > "rebuilt-$month.json"
  cmp "$month.json" "rebuilt-$month.json"
done
python3 verify.py ../king-return
```

For local archives, install Python package `chess==1.11.2`, check out the pinned commit and replace the fetch step with the command below. No names, game links, moves or positions appear in the aggregate output.

```sh
node --max-old-space-size=1800 test.mjs "$PROJECT" "$month" \
  "$ARCHIVES/lichess_db_standard_rated_$month.pgn.zst" > "rebuilt-$month.json"
```
