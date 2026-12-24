# Winning Chances are what players of the Player's level score

Until December 2026 the percentage beside the board came from the formula the Move Grades use, which Lichess fitted to strong players. We compared it with how games really ended (`docs/research/winning-chances.md`). For players of 800 to 2000 it was 10 to 30 points off where people often are. Right after a big mistake it showed a player of 800 about 5%, and those players went on to score 35. An app that tells people to give up at 5% teaches them something false.

So we decided:

1. **The percentage is what players of about the Player's rating score from there**, a draw counting half. It comes from the Engine's evaluation and the Player's rating on Lichess's scale. Without a rating it takes the one their level stands for.
2. **Right after a move it counts the position before it as well**, at three eighths. The same evaluation is worth more when it has only just come about, because the opponent often misses the reply. No curve of the evaluation alone came within 5 points, whatever the level.
3. **Move Grades stay on Lichess's formula** (ADR 0002). A grade says how good a move is, the percentage how the game goes for people like you. What is typical for a play question was measured with the grades (ADR 0020), and stays valid.
4. **Key moments stay as they were.** We expected the old formula to hide lost pieces, because it calls a game decided too early. In 200 games of players from 800 to 1399 it did so in 15, below the 40 we had said would matter, and most of those were a mate missed or walked into by a side that was winning or losing anyway.
5. **A key moment's two numbers have one base:** the best move's and the played move's. So a mistake never seems to raise the chances after the opponent has just made one.
6. The Coach is told the same numbers as the screen, and still only when the Player asks for one (ADR 0009).

## Considered options

- **Only a word**, such as "losing". The words hold on the Player's own turn: "losing" means a score of 14 to 23 in 100 at every level. Right after a mistake it means 27 to 39, so the word alone says too much. The words that the app has stay, where they say who stands better.
- **The number only on request.** That changes how often a wrong number is read, not whether it is wrong.
- **One curve for everyone**, or one for each level, from the evaluation alone. Off by up to 13 and 9 points on a day of games not used to fit them.
- **Blitz and rapid apart.** Not needed: one formula came within 5 for both.
- **Move Grades from the new curve.** At 1000 a piece hung in a level game costs 10 points in 100, not 30. Every threshold would change its meaning, and what is typical would have to be measured again. Nothing showed that the grades are wrong.

## Consequences

- The numbers beside a grade look smaller. In 200 games of players from 800 to 1400, two in three Mistakes at a key moment take off less than 5 points (the middle one 4, a Blunder 10; it was 12 and 26). That is what they cost at that level.
- The Board and a game in progress show the position itself, without the position before it. So right after a mistake there the number is up to 9 points too low.
- It assumes an opponent of about the same rating. Against the Engine at full strength it is far too kind.
- A mate the Engine sees is still said as a mate.
- When the Engine or a Review's depth changes, or a new Lichess rating scale comes, measure again.
