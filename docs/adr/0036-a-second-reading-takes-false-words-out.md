# A second reading takes false words out

At a key moment the Coach gets Stockfish's facts and still slips, about once in 15 explanations on Opus 5.6. The main point is right, and a clause beside it isn't: a king that "has to" move when a check can be blocked, or a bishop "out of the queen's reach" that is only guarded. The slip is nearly always about what the other side answers to a move the explanation names. The brief doesn't show that.

So we decided:

1. **On Opus, another call reads each key moment's explanation before the Player does.** It gets the same facts, and Stockfish's two best answers after each move the explanation names.
2. **It can only take words out.** It copies the false words, and code cuts them. It can't add a claim of its own.
3. **No cut leaves "Rb1 was better." without a reason.** Then the explanation stays as it was.
4. **When it fails or takes more than 25 seconds, the explanation stays as it was.**

Only key moments get it. An answer to a question already shows while it is written.

## What we measured

360 key moments from 360 rapid games on Lichess that nobody had read (September 2025, 120 each around 800, 1200 and 1600). The marks were written first. A strict reader flagged faults, and we read each flag by hand without knowing the version.

| Opus 5.6, low | Before | After |
| --- | --- | --- |
| Really false, of 360 | 24 | 4 |
| Cuts that took out something false or loose | | 24 |
| Cuts that took out something true | | 4 |

- **How it was counted.** A test version, with a deeper Stockfish, read all 360 and left 2 false. The version in the app then read the 54 that were flagged or cut and 66 of the others, and the table shows what it did. It cut none of the 66.
- **The point survives.** Of 35 explanations the test version changed, 6 missed the point before and 6 after.
- **It costs** 2.9 cents a key moment, and makes a month about a quarter dearer.
- **It takes** about 6 seconds: five key moments took 3 to 9 seconds before and 9 to 21 after, one run each. The app's own reason stands there meanwhile, and the next moment is read ahead (ADR 0021).

## What we tried instead

- **Haiku as the reader** found 13 of 24, and nearly all of its 16 other cuts were wrong. So on Haiku there is no second reading.
- **Showing the writer the same answers first** changed nothing: 17 of 48 flagged without them, 16 with them. The same clauses came back.
- **Letting the writer ask Stockfish** (ADR 0010) doesn't take false clauses out either: 7 really false of 156 without it, 8 with it.
- **A table of what attacks and guards each piece** found fewer false clauses than none.

## What to doubt

The strict reader, the second reader and the writer are the same model, so all three may miss the same thing. The 4 of 360 are only what was found. Coaches other than Claude don't get it, since nobody measured them.
