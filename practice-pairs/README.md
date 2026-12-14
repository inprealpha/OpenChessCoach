# How fresh is a fresh board?

Eight boards can serve a useful teaching purpose and a poor testing purpose at the same time.

**Test my reasoning** has four questions. Each has two positions for the first attempts, two more for ordinary practice, and two saved for later visits. In each reserved pair, one position has a move that answers the question and the other doesn't. Randomizing the order protects the first answer. It leaves a shortcut on the second.

## Guess without looking

I enumerated the four questions in both possible orders. On the second board I predicted the opposite of the first board’s answer to “does such a move exist?” I never looked at the second position before making that prediction.

| Baseline | Second answers correct out of 8 orders |
|---|---:|
| Always predict that no move exists | 4 |
| Predict the opposite of the first result | 8 |

Those eight orders exhaust four pairs. They are not independent trials. The shortcut predicts only whether a move exists. On four of the paths the player must still find and play that move. No human performance was measured here.

## Try the identical board in Review

I used the eight historical lines behind the reserved positions as finished games. In each case I selected the corresponding check or capture and matched the player's saved question against the recorded moves. I then chose the matching reserve slot on an eligible later date.

All eight matched the exact same position and accepted a first recorded practice answer. This deliberately constructs an overlap. It cannot tell us how often someone would encounter one in their own games.

In this feature, **fresh means unopened in the current saved practice record**. The browser does not track every position a player has seen, and a Review does not write into that record. Forgetting the question, changing pairings or starting on another device also removes that guarantee across sessions.

## What to do with the result

Use the pair to teach a distinction. For an evaluation, score the first attempt separately. Use another pool of positions and sample the existence of an answer independently on each visit. Require a legal demonstration where possible, log help separately and report missing returns. Hold out later real games as an additional check. There is no need to collect a player's private browsing history to teach this contrast.

This limitation concerns Test my reasoning. The separate **Read the reply** activity chooses cues based on later attempts and keeps its own record. Its [opportunity to revisit a cue](../cadence/README.md) is a different measurement.

## Reproduce

Run the [script](check.mjs) with Node 24 and a checkout of [c492a86](https://github.com/inprealpha/OpenChessCoach/tree/c492a86edfe775454a7909daddbdea615b5893d3) with dependencies installed. The only argument is the checkout path. The [result](result.json) includes hashes for the app code and data. The same counts held on the preceding revision.

```sh
node check.mjs "$PROJECT" > observed.json
cmp result.json observed.json
```

The script uses only the bundled boards and in-memory records. The controlled order is deliberate. [Study index](../INDEX.md) · [Research overview](../README.md)
