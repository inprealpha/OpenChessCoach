# The Player asks, the games answer: nothing the app believes about a Player is stored

A coach that learns its Player seems to need a memory of the Player: notes, a profile of weaknesses, an agent that forms theories and tests them. We tried those against real players' later games before building any (`docs/research/play-questions.md`).

- **What the Coach's own notes say.** For 24 real players the Coach reviewed ten games each and left 200 notes. Sorted by a model, 73 were general advice to look before moving, 96 said when the errors of that one game came, and 26 named a habit. Given half of a player's notes, a model picked out the other half from those of a player of about the same rating 43 times in 72, where guessing gives 36.
- **What a model makes of a player's record.** Asked whether a player does worse as Black, after a loss, in long games and so on, with the counts and what was expected in front of it, a model's estimates missed the player's later games by more than assuming no difference at all (error 36.6 for Haiku and 33.5 for Sonnet, against 25.7). When Sonnet said "worse", those players later did no worse.
- **Counting alone is worst of all** (155.9), because a few dozen games are mostly luck.
- **Counting, started from what is typical, is best** (23.6): begin at how players of that rating do, and move towards the Player's own numbers only as far as their games outweigh luck, given how far players really differ.
- **How much there is to know.** On 7.1 million games of 10,788 players, most things players believe about themselves hardly differ from one player to the next: Black, after a loss, late in a sitting, the time of day, the opening. A few do: long games, won games, mistakes in the opening, leaving something to be taken.

So we decided:

1. **The Player asks.** The Player Profile offers questions people have about their own play. The first four are the ones this Player's games answer with a difference. The rest are behind "More questions". (Whether they are improving was one of these; the rating answers it now, ADR 0025.)
2. **The desktop counts the answer** with one rule for every question (`judge`). It says there is a difference only when it is big enough to matter and at least 70% sure. Otherwise it says there is none, or that it is too early.
3. **The numbers come with it**: the Player's own, what they would be for a player of their strength, and how often luck alone does that. A gap that is more than luck but far more than players ever differ is called what it probably is.
4. **No answer is stored.** What is kept is what the Engine saw in each game, which goes with the game. An answer is counted again each time, so it follows new games, deleted games and a changed side, and nothing has to expire or be corrected.
5. **The Coach leaves nothing behind either.** Its notes about the Player are gone from the Player Profile, from what it is asked for and from what it is told, and so are the Move Grades by opening, which counted moves without saying what they mean. Both were deleted on upgrade: a note nobody can see or remove would be worse than none. The Goals a Player could write down went later: the Coach read one only when it named the game's opening, and a reader couldn't tell the answers it changed from the others (12.5 of 30 on Opus, where chance gives 15).
6. **No Coach call.** An answer about the moves leads to a position from the Player's games to play again, asked as Second chances asks everything (ADR 0019).

## Considered options

- **A notebook the Coach keeps about the Player.** What the Coach's notes were, and what an agent with a longer memory would keep. The first two results above are about it.
- **An agent that forms theories and tests them.** On 24 players, a third of them with a planted weakness, it found more of the planted ones than a fixed list of questions (7 of 8 against 4), and its theories held as often on later games (66% against 69%). They covered 1.3% of the player's mistakes against 0.8%. It costs a model call for each look, and a real weakness that size changes nothing a Player would do.
- **Type any question.** Tried first, with words matched to questions. Of 56 questions a model wrote as players, about a quarter were taken for another question and a third weren't understood. A list says what the games can answer.
- **Tell the Player without being asked.** Most answers are "no more than others", which is only news to someone who believed otherwise.
- **Only the newest games.** The newest 100 give nine tenths of all that can be known, so the Engine looks through 100. Results are free to count, so those go back 1,000.

## Consequences

- What is typical was measured with this app's Engine at its quick depth, and has to be measured again when the Engine, that depth or the Mistake threshold changes. The first try used Lichess's evaluations and was wrong for the app: it told Players they were good at endgames.
- How far players differ comes from Lichess's evaluations of 2014 and is assumed to hold for this Engine and for today.
- Looking through 100 games takes a desktop a few minutes, once. Second chances has done 40 of them already.

## Amendment: only questions whose answers differ

There were fifteen questions. We gave the newest 100 games of 109 people rated 800 to 2000 to the app's own code (`docs/research/play-questions.md`). Ten questions told fewer than 1 in 20 of them of a difference: Black, after a loss, late in a sitting, the time of day, the opening, stronger opponents, endgames, after a mistake, while worse, and the opponent's mistakes. An answer that is the same for everybody isn't about the Player's games. "When do my mistakes happen?" named a difference for 12 people, and the question about the first ten moves had told each of them already.

Four are left, always in the same order: won games, pieces left to be taken, the first ten moves and long games. What is lost: a Player who believes they are worse with Black is no longer told that it looks like luck. A new question has to pass the same mark.
