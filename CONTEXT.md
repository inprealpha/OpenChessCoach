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
A Blunder, or a move that loses the queen, in an Engine Game answered while the game is on: the Player may be asked for the opponent's best answer, hears what the move allows and may take it back. A Mistake, or a Blunder that only misses a chance, waits until the game is over. The Coach says it on its best model, and otherwise the app does, from checked facts. Optional.
_Avoid_: Real-time analysis, commentary

**Hint**:
What to look at before choosing a move, without naming the move. The app says it, from the board and the Engine's line, with no Coach call. Offered in Engine Games, Puzzles and Lessons, and given unasked when a game stops a second time in one position.
_Avoid_: Tip, suggestion, assist

**Pupil**:
A beginner that the Player teaches in their own words. It plays exactly by that, in positions from real games, so that the Player sees where what they go by helps and where it goes wrong. The Coach passes on what they said, the Engine says what went wrong, and after three corrections it has learnt it.
_Avoid_: Student, bot, trainee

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
A position from the Player's own game to play again until they find a sound move: one graded Best or Good. In most of them the Player made a Mistake or a Blunder; in the others they held, and the question doesn't say which it is. It comes back on two later days at most. Questions they got wrong in a Lesson come back here too. A mistake that left a piece to be taken, found on both of its first two days, comes back the third time as a **stand-in**: a position from somebody else's game that they never saw, so that remembering the move isn't enough. **Safe moves**, among the Puzzles, asks the same of positions from other people's games, which are never counted as the Player's. After a move that fails the Player may be asked for the opponent's **best answer** before they read why, and after one that works for their **next move**, where players of their rating often go wrong there.
_Avoid_: Flashcard, mistake drill, second look

**Held**:
The Player played a sound move in a position where players of their rating often go wrong.
_Avoid_: Survived, near miss

**Player Profile**:
Who the Player is: their level, account, rating and how they play, with what the Coach remembers. How they play is counted from their games each time it is asked for and never stored: their **traits**, the **decisions** they keep getting wrong or got over, and the ideas, such as knight forks, they found, missed or gave the opponent. The Coach hears all of it when the Player asks about themselves, and what concerns the move when they ask about a move.
_Avoid_: Memory, weakness profile, player model

**Piece of work**:
The one thing the Player agreed to work on, always something to watch in every game, such as “They moved: what can they take, now and after your move?” It stays on the main menu until they change it or drop it, with what the app counts in the games since. The Coach or the app advises it; only the Player keeps it. The Review of a game asks for it, naming pieces they lost the same way in other games, and says how it went in each game since.
_Avoid_: Goal, task, streak

**Plan**:
Two to seven things to do in the app, in order, one for each time the Player sits down, such as “Safe moves”, then “Lesson: Pins”. The Coach makes it when they ask for one, and only the Player keeps it. The step that is next stands on the main menu, after the game they have just played, until the Player drops the plan or keeps another. It has no days, so nobody falls behind. A step is done once the Player has done it, from wherever they began it: a first try in Safe moves or Second chances, a Puzzle, a Lesson to its end, a finished game. They can skip one, and one a day is enough: after that the main menu leads as it does without a plan.
_Avoid_: Schedule, programme, training plan

**Same decision**:
Two positions in which the Player has the same thing to decide: the same move would be wrong in both, few squares differ, and two of these three are the same: the opponent's last move, the better move and how the mistake is punished. The app works it out; the Coach never decides that two mistakes are one.
_Avoid_: Same idea, similar position

**Wish**:
A way of being taught the Player asked for, such as "show me the plan too", kept in their own words once they said yes to it.
_Avoid_: Teaching style, learning preference

**Correction**:
What the Player says is so about them, such as "I resign when I have to go", in their own words: something the Coach should know or had wrong. It changes what the Coach makes of a number, never the number. It stands in the Player Profile under **What the Coach remembers**, with everything the two talked about that the Coach is reminded of, and the Player can have any of it forgotten.
_Avoid_: Personal fact

**Trait**:
Something players of the same rating really differ in, such as winning won games or keeping their pieces safe. The Player is good or weak at it only when their games show more than chance does; otherwise they are like other players, or it is too early to say. Held against their own older games, they can also have got better or worse at it.
_Avoid_: Insight, statistic, weakness report
