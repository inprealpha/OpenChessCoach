# Ask before the Review tells

ADR 0016 gave the Player their own mistakes to solve. The Review of the same game worked against it. It opens on the first mistake with the better move drawn on the board, so by the time Second chances asked, the answer had been read. Worse, a position the Review had just explained was still offered as new, and finding it a minute later counted as knowing it.

So we decided:

1. **The Player can try first.** Before a Review is made, the screen says how many of the Player's moves are worth another try and offers them, the costliest first, at most a day's share. The Review is made meanwhile, so nobody waits for it. **Start the Review** stays one press away. After an Engine Game the screen asks at once: **Try your worst moment** leads, while one is left whose better move the Player hasn't been told (2026-12-24).
2. **Reading an answer is not finding it.** A mistake whose Review the Player has read waits until the next day, like one they asked to be shown in Second chances. It is one record: the log of tries. The Review writes a line in it, which is never a first try, so it neither counts for the Player nor against them. The same goes for a better move the Player was told, or left to find, during an Engine Game: `Show me` and `Carry on` name it, and after `Take the move back` they look for it themselves (2026-12-24). Before, a second chance asked for it as new minutes later and counted it as found at the first try.
3. **What the Coach has written is used again.** Once a game has its Review, a second chance from it ends with the Coach's explanation of that move, in place of the reasons read from the board. It costs no new Coach call.
4. **One habit, never a diagnosis.** In 323 mistakes from Lichess games, the Engine's best answer was a check or a capture (other than taking back) after 48%, against 16% after sound moves. That is true of players in general. The app says it in the Player's own numbers, from ten mistakes on and only when at least a third of theirs show it, as something to look for before moving.

## Considered options

- **Tell the Player they moved too fast.** 102,000 games with clock times (Lichess, May 2017) say this would be a false reason. Quick moves go wrong less often than slow ones, because easy positions are played quickly. At equal difficulty, by Maia-3, moves played quickly were still no worse than expected (1,977 moves). How a player uses the clock is a steady trait (0.77 between two sets of their games, ratings accounted for), but steady is not the same as harmful.
- **Always hide the Review behind the tries.** A Player who came for the Review gets it. Trying is an offer.
- **Make the Review ask at each key moment.** The same questions in a second place, with a second set of rules for what counts. Second chances already does it.
- **Rank by what the Player could learn next**: the size of the loss times how much more often players 300 points stronger find a sound move. It picks other positions than ADR 0016's order, but nothing shows yet that they teach more.

## Consequences

- That trying before reading helps in chess is an assumption, as in ADR 0016. It is well supported in other subjects.
- "Fixed" isn't proof of learning. Among 395 players who met a position again with no practice, 42% found a sound move, most of them in openings.
- The desktop looks through the game when its Review screen opens, and an Engine Game as soon as it is saved. On six games at full depth that took 3 to 22 seconds. **Start the Review** never waits for it.
