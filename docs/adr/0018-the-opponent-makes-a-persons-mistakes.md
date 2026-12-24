# The opponent makes a person's mistakes: Maia-3 plays, the Engine judges

Practice games are where a Player uses what they learned. Until now the opponent was Stockfish at one of four levels, made weaker by picking worse moves at random. We measured it before changing it (`docs/research/human-opponent.md`): 3,268 real moves from Lichess games of November 2026, and simulated games at every strength.

- **It was far too strong.** Simulated players from 1000 to 1900 scored 0 to 19% against Casual, the level most Players got.
- **It made the wrong mistakes.** Casual gave up about 0.045 a move (winning chances, 0 to 2) against every rating, where real players give up 0.124 at 1000 and 0.064 at 1900. At equal strength, Stockfish plays the move the person played about half as often as Maia-3 does.
- **Maia-3 makes the right ones** when it draws each move from the chances it gives every legal move: as often as real players, and as big, from 400 to 2000. Its likeliest move alone plays far better than the people it copies.

So we decided (points 2 and 3 amended by ADR 0023: a device that keeps the model plays by it itself):

1. **A Player picks an opponent by rating**, 400 to 2000 on the Lichess blitz scale, or the Engine at full strength. The first choice follows their linked rating, or their level without one. After that the app reads their level from their moves and results (`docs/research/level-from-moves.md`): it offers the strength they last played, or the one nearest to that level once it is 125 points away, with the reason in one line. A pick by hand stays until they leave the screen.
2. **With the desktop in reach, Maia-3 plays the rated opponents**, on the desktop, drawing from its chances. The draw is as they come up to 1300, and leans to the likelier moves above that (temperature falling to 0.8 at 1900), where Maia-3 is slightly too loose.
3. **Without it, Stockfish plays** at strengths set so that a simulated player of that rating scores about half. This is the case away from the desktop, before the model is downloaded, and when a move takes over 5 seconds (20 on this device, ADR 0023). The form says which of the two plays.
4. **The Engine still judges.** Move Grades, Winning Chances, Hints, draws and Live Coaching are the Engine's, as before (ADR 0002, ADR 0007). Maia-3 never grades a move, and a language model never picks one.
5. **A second chance solved while winning can be played on from**, against this opponent. Players fail to win about 4 of 40 games they were clearly winning. From such positions a simulated player beats the Engine at full strength 8% of the time, and an opponent of their own level 60%.

This adds a use to ADR 0011, whose rules for the Coach don't change, and an exception to ADR 0007: in a game against a rated opponent, the opponent's moves come from the desktop when it can be reached.

## Considered options

- **Keep Stockfish and lower its strength.** It fixes the score and not the mistakes: a Player would learn to wait for a piece thrown away at random. It stays as the fallback.
- **Maia-3's likeliest move.** The usual way to run it. Its 1300 gives up 0.044 a move, like the old Casual.
- **An Engine check that stops hopeless blunders.** Not needed: Maia-3's biggest mistakes are as frequent as people's.
- **A language model as the opponent.** Slow, costs a call for each move, and guesses human moves worse than Maia-3 (ADR 0011).
- **Following the linked rating for good.** It is better only while the Player is about as strong in the app as their rating says (50 points off). Without an account there is nothing to follow.
- **Moving by 200 after three more wins than losses.** The rule until 24 December 2026. After a wrong first pick the game was even 38% of the time, and it is 61% with the level read from moves and results.
- **Leaving games with Live Coaching or a take-back out of the count.** Live Coaching is on by default, so it would do nothing for most Players. The aim is an even game for the way they play, help included.
- **A screen of its own for winning won games.** Second chances already hold 75 to 90% of the moves that threw such games away.

## Consequences

- It started at 800. The ratings of 400 and 600 were added once Maia-3 was measured there (`docs/research/low-ratings.md`): a simulated player of 600 scored 22% against the 800, and about one in five active players on chess.com is nearest to 400 or 600.
- The rated opponents are measured against simulated players and real moves, not yet against real people playing them.
- The same opponent plays differently on the phone away from home, until the phone has the model too (ADR 0023).
- Stockfish, as the fallback, still errs at random in 1 to 6% of its moves at most strengths: its lowest skill plays at about 1100, and its steps are coarse.
- Games saved under the old level names keep them.
