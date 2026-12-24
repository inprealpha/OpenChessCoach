# After a Blunder in an Engine Game, the Player looks for the opponent's answer first

After a Blunder, Live Coaching says why the move fails and offers it back (ADR 0009). Second chances ask the Player to play the opponent's best answer before they hear the verdict (ADR 0022), because most big mistakes fall to a move the Player finds from the other side. During a game that step is worth more: the position is their own, and they can still take the move back.

A game is also where a question is most in the way. We counted how often it would stop one, on 2026 Lichess games, for one side of the board:

| Rating | Mistakes and Blunders | Blunders only | More than four Blunders |
| --- | --- | --- | --- |
| 800 to 999 | 4.2 a game | 2.9 | 23% of games |
| 1000 to 1299 | 3.9 | 2.6 | 18% |
| 1300 to 1499 | 3.6 | 2.3 | 13% |
| 1500 and up | 3.2 to 3.3 | 2.0 to 2.1 | 10 to 11% |

So we decided:

1. **Only a Blunder stops the game** (2026-12-24). A Mistake waits: it counts on the card after the game, and the Player looks for the better move then (ADR 0017). Until then both stopped it, and nothing was left to find afterwards.
2. **Only where the board and the Engine's line show why it fails.** There is then something to find, the reason is ready when the Player has answered, and the Coach is never asked. The numbers above are the most it can come to.
3. **The way on is one press, before any answer**: `Take the move back`, `Carry on`, or `Show me` for the answer.
4. **It says that the move is a Blunder.** In a second chance that would give the verdict away. Here the stop has already said it.
5. **The answer isn't played.** The game stays where it was, with the answer drawn as an arrow and the reason beside it. A Player who found it hears only what it costs.
6. **The same move isn't asked about twice in a game.**
7. **One record with Second chances.** Once 18 of the Player's last 20 answers were good, wherever they gave them, a game no longer asks. Second chances go on asking in one position out of four, and a game asks again once answers go wrong there.
8. **The answers come to the desktop with the finished game**, over the same queue as games played away from it. The desktop's Engine judges them again (ADR 0007). A game given up leaves no answers.

9. **A move taken back was still played** (2026-12-24). It counts on the card after the game ("2 moves · 1 Blunder (taken back)") and comes back in Second chances from the next day on (ADR 0017). Before, the card could say "no Mistakes" after a Blunder that was taken back, and Second chances never saw it.

## Considered options

- **Stop at Mistakes too, as before, or never stop** (2026-12-24). In 540 whole simulated games at 700, 1000 and 1400 we counted the costly mistakes that got a try of the Player's own before the app named the better move, in 30 minutes of play, tries and Review. Stopping at Blunders only gave as many as stopping at both (0.93 times, 0.84 to 1.03), with 3 to 4 stops a game instead of 5 to 6, and left something to find after 7 to 8 games in 10 instead of none. Never stopping gave 0.60 times (0.55 to 0.67): a move taken back is a try too, and a quick one. This takes every stopped Player to take the move back. If only half do, stopping at Blunders only is ahead of both.
- **Ask after Mistakes too.** More than four stops with a question in 31 to 38% of games below 1500.
- **Ask on moves that were fine as well**, as Second chances do. It would stop every move of the game.
- **Play the answer on the board and go on from there.** The opponent would then play the Engine's best move, not its own (ADR 0018).
- **Ask in words, or from a list of moves.** Rejected in ADR 0022 for the same reasons.

## Consequences

- **That this makes a real Player better is not shown.** `game_looks` keeps each Blunder asked about, the answer, the time and whether the move was taken back.
- With an Engine at the depth real games use, the question came 0.3 to 0.4 seconds after the move and the reason 0.1 to 0.9 seconds after the answer, in one browser on one machine.
