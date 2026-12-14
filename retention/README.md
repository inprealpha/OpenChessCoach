# After a correct answer, test the next decision

**Reserve one question from a different game before the learner starts the first exercise.** After the player's non-checking capture, show the board from the other side with the last move visible. Ask “What should they play?” Give the whole board and one unaided attempt. Follow with the consequence on the board, then reveal the game reply. Use a different opening code, capture square and answer square on the return visit. A correct answer demonstrates one instance of finding counterplay.

An answer absent at this point in the game is particularly valuable. Someone who remembers the game can otherwise pass by replaying it. Keep some familiar cases in the mix. Announcing that the opponent missed something lets the learner eliminate a move from memory. Reveal that fact only after commitment. Record first attempts separately from hints, retries and skips. Save successes as well as mistakes. Claim only that the reply went unplayed in this position, since a learner may have seen it elsewhere.

Use roughly 45 seconds at the beginning of a later session, before hints or a recap. Show one verified line. If a legal answer falls outside the available analysis, leave it ungraded. When there is no suitable second game, offer a continuation or a new lesson. Keep the continuation under practice. A specific prompt to play as the opponent differs from noticing the danger before making a move in a game.

## What happened in public histories

The first check asked how often someone could practice choosing which piece should take back. Across 224 players and 20 rated games each, 3,771 positions, deduplicated within player, offered two legal recaptures. With stored analysis, 329 met both search thresholds. Of the 321 cases in which a recapture was played, copying it scored 255 successes. Only 39 players had a verified error plus a second eligible game on a different target square. Only three had the same two piece types with the preferred type reversed. Extra analysis of unplayed alternatives raised coverage to 56 players.

The second check looked for a clear opponent reply to the player's capture. In a 100-player subset, 1,232 of 5,291 candidates met both thresholds. Copying the actual opponent reply scored 1,114 successes (90%). The other 118 answers included 60 immediate recaptures and 58 alternatives. A simple material-exchange rule found 43% of those answers. Excluding the remembered game reply raised its score to 63%. At depth 13 the top move stayed the same in 116 of 118 cases, but only 103 still met every threshold.

| Histories with a possible pair | 5 games | 10 games | 20 games |
|---|---:|---:|---:|
| Recapture error and another decision | 4/224 | 14/224 | 39/224 |
| Any qualifying source and a different unplayed reply | 25/100 | 44/100 | 72/100 |
| Both replies went unplayed | 4/100 | 11/100 | 26/100 |

The rows count pairs that can be assembled in either order. A pair could use two already completed games. A different question is how often the second position occurred later. At 20 games, **51 of 100** histories had an unplayed qualifying target at least two calendar days after the source. This is a historical supply count. It says nothing about whether a learner would return.

The rows have different requirements. The second is an upper bound for occasional practice. Its first decision need not have been a mistake. At 20 games, only 11 of 100 histories offered two unplayed answers of the same broad type. Similar triggers do not establish that both decisions turn on the same tactic.

## Did anything carry into play?

I selected the first comparable opportunity in each game **before reading the move**. A player could make a contested capture that looked reasonable by material. All choices counted, including another capture or a noncapture. After filtering, 1,698 opportunities remained. The player made the selected capture 575 times, a different capture 186 times and a noncapture 937 times. At depth 10, 289 decisions lost at least 120 centipawns.

After a miss, 72 of 81 players avoided another on their first qualifying later board with a different opening code, on a different target square and at least two calendar days later. **Even after shuffling outcomes within each player, apparent recovery averaged 82%.** The observed 89% fell within the middle 95% of 1,000 shuffled results (73–90%).

Of those 1,000 draws, 52 reached or exceeded the observed rate. The [exact calculation](../limits/README.md) gives 81.78% mean recovery and puts 3.91% of all allocations at or above the observed rate. Restricting the comparison to allocations with 81 eligible accounts raised that fraction to 5.85%. Neither comparison controls for differences in position difficulty.

Across all 100 players the mean error rate rose from 16.45% in games 1–10 to 18.26% in games 11–20. Selecting the 41 players with at least two early errors made the rate look better, falling from 29.78% to 20.26%. The same pattern held after dropping 150 cases where depth 7 and 10 disagreed. No training intervention is recorded in these data.

Choose opportunities from the board before seeing the played move. Include decisions to take and to decline. Show examples and counts with ambiguous cases flagged. Rates on a handful of games have limited precision. Select the observation window independently of the error that triggered the lesson. For a causal test, randomly assign eligible learners to the delayed probe or equal-time ordinary review, reserve future positions by the same rule in both groups, and compare the rate of severe misses on qualifying decisions at a fixed horizon. Report attrition and exposure. Do not condition on passing or returning.

[Protocol and limitations](methods.md) · [Learning research](references.md) · [Check the tabulations](check.py) · [Full reproduction](reproduce.py) · [Aggregate results](results.json)
