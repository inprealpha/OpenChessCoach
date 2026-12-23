# After every move in a second chance, the Player plays the opponent's best answer

A second chance brings back the same position. That proves the Player remembers it, not that they do better anywhere else. We looked for practice that carries over to positions they have never seen, and tested it on public Lichess games before building anything (December 2026).

- **No set of positions covers what comes next.** For 60 players rated 1000 to 2000 and their next 6,134 Mistakes and Blunders, we counted how many held a trap that practice would have shown: the same wrong move with the same best answer, whatever else is on the board. Their own last 200 mistakes covered 0.8%, 200 random mistakes at their level 0.4%, 200 Puzzles 0.2%, and the 200 commonest traps at their level 3.4%.
- **One habit covers a lot.** In games of September 2026, mistakes answered by a plain capture make up about 60% of the difference between players under 1200 and players over 1800.
- **They can see that capture.** With the wrong move on the board, Maia-3 at the Player's own rating picks it first 72 to 82% of the time. A quiet answer it finds 36 to 48% of the time.
- **Looking helps a simulated player.** One that counts the likeliest answer before moving makes 7 to 10% fewer mistakes, knowing nothing else. A hundred rating points are worth 4% in the same simulation.

So we decided:

1. **After the Player's move, whichever it is, they play the opponent's best answer**, and hear the verdict after that. It is asked for moves that work too, so being asked says nothing about the move.
2. **Until they play the answer, they can take their move back.** Nothing is graded, counted or shown before. This is the step to practise: see the answer, then decide.
3. **It costs one move on the board**: no text to read first and no button between. The move is graded while the Player looks for the answer. Where only one answer is legal, or the game is over, nothing is asked.
4. **Any answer as good as the best one, give or take an Inaccuracy, is a good answer.** The app never says no to a move because the Engine prefers another equal one.
5. **It fades.** Once 18 of the Player's last 20 answers were good, they are asked in one position out of four, until answers go wrong again. The position never decides it.
6. **Each try keeps what happened**: the answer played, the moves taken back and the time for each. That tells a Player who didn't look from one who looked and didn't see.

## Considered options

- **The same trap in another position**, from 6.2 million Puzzles. A strict match passes a blind judge (69% the same idea) and exists for 12% of mistakes. The looser match that reaches 58% has the same idea 20% of the time.
- **A twist**: the same position with one piece moved, so that the rejected move becomes right. It exists for 48% of mistakes, and by our reading about half of those turn on the reason the first position taught.
- **The commonest traps at the Player's level.** The best set of positions we found, and still nothing for 96 of 100 later mistakes.
- **Ask only after a wrong move.** The question would give the verdict away.
- **Let the Player change their move after playing the answer.** It needs one more button on every try, and taking the move back before the answer does the same.
- **Name the answer in words or pick it from a list.** A list shows moves the Player hadn't thought of.

## Consequences

- **That this helps a real Player in real games is not shown.** The 7 to 10% comes from simulated players, and every try is now two moves long. The test is in the Player's own games: mistakes answered by a capture, for every 100 moves, before and after. It takes hundreds of games to see a change of 10%.
- One Player's gap between not looking and not seeing is noise before about 100 answers, so the app says nothing about it.
- Tries from before (`rules` below 4) had no such step, and aren't compared with later ones.
- Live Coaching asks the same question after a Blunder (ADR 0024), and both keep one record of the answers.
