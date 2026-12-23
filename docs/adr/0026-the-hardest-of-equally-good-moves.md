# A Review asks which of several good moves is hardest to answer

A Review talks about mistakes. Of the Player's sound moves it could only say that they were sound, and that another was a little better by the Engine's score. But moves the Engine rates the same aren't the same against people: after one the opponent has an obvious answer, after another half of them go wrong. Stockfish doesn't know what people play, and Maia-3 doesn't know what is wrong. Together they can say which move is which. We tested whether that is true before building anything (December 2026, `docs/research/testing-moves.md`).

- **It shows in real games.** In 6,248 positions from Lichess games of October 2026 with two or more sound moves, players who chose the one that this measure liked best and the Engine didn't were 3 points of winning chance better off three moves later, and players who chose the Engine's favourite instead were 1 point worse off. The formula and the three tests it had to pass were fixed on earlier games.
- **Nothing simpler does it.** The size of the threat, the number of good answers, checks and captures add nothing.
- **It is common, and rating doesn't help.** One choice between sound moves in five has one that works clearly better. Players from 800 to 1900 find the best one about as often as each other.

So we decided:

1. **A Review asks one question, at most, about a move the Player got right**: "Which would you least like to face?", with two to four sound moves. Until the Player picks, the page shows no arrow, best move, grade or comparison for that move. Then the Player sees how many players at this level go wrong after each, the usual mistake, and why it fails.
2. **Only a clear case is asked about.** At least three in ten go wrong after it, clearly more than after any of the others. The best case in the game is the one shown. In 40 games, 24 had one; in the others there is no question.
3. **Sound means sound for the Player too.** A move after which they would go wrong as easily as their opponent is left out.
4. **The numbers are what happened, not what a model expects.** "6 in 10" is how often opponents went wrong in real games where Maia-3 and the Engine expected that share.
5. **The Review never waits for it.** The desktop looks after the Review has opened, in short searches that let anything the Player asks for go first, and saves what it finds with the Review. No Coach call. Without Maia-3 there is no question.
6. **The move played keeps its Move Grade.** A testing move is no better than the others by the Engine, and the app doesn't say it is.

## Considered options

- **Say it on every sound move.** True, and too much: a Review would be about something else on every move.
- **Tell instead of ask.** Shorter, but the Player tries before being told (ADR 0016), and putting yourself in the opponent's place is the habit to practise.
- **Grade moves by how well they work against people.** The Engine decides what is true (ADR 0002), and such a grade would change with the opponent.
- **Openings that score best at the Player's level**, from 7.3 million games. The differences are real, but a Player who changed their whole opening repertoire would score about 1 point more in 100 games.

## Consequences

- **That the question makes anyone play better is not shown.** Players of 1900 are no better at this than players of 800, so it may be a skill nobody practises or one that can't be learnt this way. In a position with a clear case, those who missed it gave up about 10 points of winning chance out of 100, so there is something to win.
- It costs the desktop 10 to 20 seconds of one processor core for each Review, once.
- Another Maia model, or a change to the Engine's quick look, needs the numbers measured again.
