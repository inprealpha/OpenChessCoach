# OpenChessCoach

A chess learning app that teaches from the player's own moves, with a chess engine supplying the facts and an optional Coach to explain them and answer questions.

## Language

### People and roles

**Player**:
The person learning chess in the app.
_Avoid_: User, student, learner

**Coach**:
The language model the Player chose, such as Claude, in its teaching role: it explains in plain language why the Engine's verdicts hold (what a move does, what the alternatives were, why they are worse) and never judges a position on its own.
_Avoid_: AI, tutor, bot, assistant

**Engine**:
The chess engine that is the sole judge of evaluations and good or bad moves.
_Avoid_: Computer, AI, bot

### Games

**Engine Game**:
A game the Player plays inside the app, against an opponent of a chosen rating or the Engine at full strength.
_Avoid_: Bot game, computer game, live game

**Imported Game**:
A finished game the Player played elsewhere (Lichess, chess.com, or pasted PGN) and brought into the app.
_Avoid_: External game, online game

### Judging moves

**Move Grade**:
The Engine's verdict on a single move, based on how much it gives away compared with the best move, not on its rank among the Engine's choices. A sentence says it plainly: "Bg5 was a mistake".
_Avoid_: Accuracy, rating, score, is graded

**Winning Chances**:
What players of about the Player's rating score from a position, as a percentage with a draw counting half, from the Engine's evaluation of it.
_Avoid_: Win probability, odds, eval

### Teaching

**Review**:
A walk-through of a finished game: a short overview of the whole game, then its key moments.
_Avoid_: Analysis, post-mortem, game report

**Why Question**:
The Player asking the Coach why a move or position is good or bad, or saying why they chose a move and hearing what that thought missed.
_Avoid_: Explain request, query

**Live Coaching**:
A Blunder in an Engine Game answered while the game is on: the Player may be asked for the opponent's best answer, hears what the move allows and may take it back. A Mistake, or a Blunder that only misses a chance, waits until the game is over. The Coach says it on its best model, and otherwise the app does, from checked facts. Optional.
_Avoid_: Real-time analysis, commentary

**Hint**:
What to look at before choosing a move, without naming the move. The app says it, from the board and the Engine's line, with no Coach call. Offered in Engine Games, Puzzles and Lessons.
_Avoid_: Tip, suggestion, assist

**Lesson**:
An interactive session that teaches a topic, such as an opening, a Theme, an endgame or a way of thinking during a game, by asking the Player to choose moves and explaining the consequences of their choice. It is one part of the Course, never the Course itself.
_Avoid_: Tutorial, drill

**Course**:
All the Lessons, from complete beginner to the end of intermediate level, in four Tracks and two Lesson levels, in the order the app suggests them. Nothing in it is locked.
_Avoid_: Curriculum, syllabus, learning path

**Track**:
One of the Course's four strands: Themes, endgames, openings, and how to think during a game.
_Avoid_: Category, section

**Lesson level**:
Who a Lesson is for: beginner or intermediate. Not the Player's own level (beginner, casual or club), which the Player Profile records.
_Avoid_: Difficulty, stage

**Learning goal**:
What a Lesson teaches, in one or two sentences on what the Player can do afterwards.
_Avoid_: Objective, target

**Prior knowledge**:
The Lessons a Player should know before a Lesson. It decides the order of the suggestions; it never locks a Lesson.
_Avoid_: Prerequisite, requirement

**Key idea**:
The one idea a part of a Lesson shows, in a line. It never names a move the Player has to find, in the opening Lessons too.
_Avoid_: Takeaway, moral

**Tempting move**:
A natural-looking move that many players would reach for and that often goes wrong. A part of a Lesson can start with one on the board: the Player plays the opponent's best answer to it before choosing their own move.

**Theme**:
A recurring pattern that wins material, gives mate or saves a game, such as a fork, a pin, a back-rank mate or a perpetual check, taught in a Lesson and practised in Puzzles. The Themes Track starts with the basics every Theme builds on: attack and defence, check, and mate.
_Avoid_: Tactic, motif

**Puzzle**:
A position from a real game where the Player must find the strongest continuation, used as practice after a Lesson.
_Avoid_: Exercise, tactic, problem

**Second chance**:
A position from the Player's own game to play again until they find a sound move: one graded Best or Good. In most of them the Player made a Mistake or a Blunder; it comes back on two later days at most, and is fixed when solved at the first try all three times. In the others they held, and the question doesn't say which it is. The day's first new one is a mistake from their newest game that has one. Positions from other people’s games come when none of the Player’s own is left, to try once: most with a trap, some without. Below 1400 they ask something else: which of three moves lose something, and those judged wrong come back. A question the Player got wrong in a Lesson takes the place of one of those, on another day. They are never counted as the Player's. After their move the Player may be asked for the opponent's **best answer**, and hears the verdict after that. Why their move works or fails, the Coach says on its best model, and otherwise the app does.
_Avoid_: Flashcard, mistake drill, second look

**Held**:
The Player played a sound move in a position where players of their rating often go wrong.
_Avoid_: Survived, near miss

**Testing move**:
Among moves that are equally sound, the one players of the opponent's level most often answer with a Mistake or a Blunder. A Review asks about one at most, on the Player's own move, and the Player picks before being told.
_Avoid_: Trappy move, practical chance

**Player Profile**:
Who the Player is: their level, rating, how often they go wrong, how they play and Lesson progress. How they play is counted from their games each time it is asked for and never stored: their **traits**, the **decisions** they keep getting wrong or got over, and the ideas, such as knight forks, they found, missed or gave the opponent. The Coach hears all of it when the Player asks about themselves, and what concerns the move when they ask about a move.
_Avoid_: Memory, weakness profile, player model

**Same decision**:
Two positions in which the Player has the same thing to decide: the same move would be wrong in both, few squares differ, and two of these three are the same: the opponent's last move, the better move and how the mistake is punished. The app works it out; the Coach never decides that two mistakes are one.
_Avoid_: Same idea, similar position

**Wish**:
A way of being taught the Player asked for, such as "show me the plan too", kept in their own words once they said yes to it.
_Avoid_: Teaching style, learning preference

**Trait**:
Something players of the same rating really differ in, such as winning won games or keeping their pieces safe. The Player is good or weak at it only when their games show more than chance does; otherwise they are like other players, or it is too early to say. Held against their own older games, they can also have got better or worse at it.
_Avoid_: Insight, statistic, weakness report
