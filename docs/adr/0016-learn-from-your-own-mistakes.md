# Learn from your own mistakes, not from decks

Learn had grown to nine activities. Seven of them were small sets of prepared positions (four boards in one, two in another), each with its own screen, rules and record. None used the mistakes a Player had actually made, although the desktop already held their games, and nothing told a Player which one to open. The Player Profile, meanwhile, listed openings as strengths and weaknesses.

We looked at 262,000 mistakes in 118,000 Lichess games (July 2014, analysed, slower than bullet) before choosing what to build. Three results decided it.

- **A few games can't say what a Player is weak at.** Take the kind of mistake a player made most, compared with others, in their first 5, 10 or 20 games: it was still more common than average in their later games 51 to 61% of the time, depending on how mistakes are sorted (50% is a coin toss). The Player Profile's own rule for a weak opening held up in later games 48 or 49% of the time.
- **How often a Player goes wrong is steady, and noisy over a few games.** The rate in 20 games correlates 0.79 with the rate in later ones. Yet two sets of 20 games by a player who hasn't changed differ by anything from 26% fewer to 35% more.
- **The size of a mistake says nothing about whether a Player could have avoided it.** Maia-3's chance that a player of that rating finds a sound move is well calibrated on 306 of these positions, and has a correlation of 0.09 with the size of the loss. About a fifth of mistakes are ones that most players 300 points stronger make too.

So we decided:

1. **Second chances.** The desktop looks through the Player's 40 newest games while idle, with its own Engine and no Coach call. Each Mistake or Blunder comes back as a position to play again. The most useful come first: the size of the loss times how reachable a sound move is at the Player's rating (Maia-3 on the desktop; one half when it isn't there). Two kinds count double, because those are the ones stronger players stop making (below): a mistake the opponent punishes plainly, with mate or with a capture or check that wins something, and a missed chance to win something.
2. **Found means sound, not best.** Any move graded Best or Good solves it. Solved at the first try, a position comes back after 3 days, then after 10, and is fixed the third time. After a miss it comes back the next day, and the count starts again. When a position is due is worked out from its tries, so there is no second record to disagree with them. What came back and what is new take turns, five new ones a day at most (first amendment below).
3. **The reason comes from the facts, not from the Coach.** A move that fails is explained with the facts ADR 0009 gives the Coach, read from the board and the Engine's line. A claim they don't confirm is left out: the plain line is better than a wrong reason.
4. **No diagnosis.** The Player Profile shows how often the Player goes wrong, and nothing about whether that is changing: 20 games against the 20 before noticed a fifth fewer mistakes one time in five, so the rating answers that (ADR 0025). Strengths and weaknesses by opening are gone, from the screen and from what the Coach is told. The Move Grades by opening stayed as counts until the Player could ask whether they play some openings better (ADR 0020).
5. **Practice has three choices:** Second chances, Lessons and Puzzles. They stand on the main menu, each saying what waits there: the Learn screen that only led to them was one more tap before the first move (#317). Once the day's positions are done, or enough of them (the five new ones, or eight in all: about ten minutes), the menu offers a game at the Player's level, unless they have played that day: their games are where new positions come from. After that it offers the next Lesson. The prepared activities are removed, and with them the Coach's suggestion of which one to try.

## Considered options

- **Name the Player's weakness and train it.** What most products promise. The data above says the name would be wrong about half the time.
- **Let the Coach choose what to practise.** It costs a model call for each choice, and has the same few games to go on.
- **Search every position at full depth.** The same mistakes, about five times slower. A quick search (depth 10) picks out the moves worth a full one: it kept 52 of 57 on a sample of eight games. With single-threaded Engines (ADR 0007) it keeps every move that gives up an Inaccuracy's worth or more: 368 of the 412 a full search finds in 68 games, positions already decided aside, where 367 were kept before.
- **Ask Maia-3 which mistakes players 300 points stronger no longer make.** It knows: where it says a position gets easier with rating, it does (520 games, February 2019). But plainly punished mistakes fall by three in four from players under 1200 to players over 1800, and the others by two in five, so counting those double puts nearly as much of what stronger players avoid first (21% more than the size of the loss alone, against 24% with Maia-3 as well), with no search.
- **Count only the plainly punished ones double**, as the app did for a day. In 1,600 games (February 2019) that made 98% of the best five from 20 games the same kind. Missed chances are the second largest part of the difference between players rated 900 and 1800 (24%, after 69%), and players 300 points stronger make a quarter fewer. Doubling both teaches as much by that measure and puts missed chances in about one position in five.
- **Only positions the Player has reached twice.** 1.5% of mistakes happened in a position the same player met again.
- **Keep the prepared activities behind a menu.** They were about 17,000 lines to maintain for some 100 positions. Git has them if one earns its way back.

## Consequences

- That trying your own mistakes again makes you stronger is an assumption. Spacing and retrieval help in other subjects; nothing here shows it for chess. The rating is how a Player would notice (ADR 0025), and it can't say what helped.
- The data is from 2014 and one site (median rating 1668). A true weakness may still exist: a planted one that doubled a kind of mistake was found 72% of the time after 20 games. Real ones were weaker than that.
- The tables of the removed practice stay in the database, unread, so no Player's answers are deleted.

## Amendment: what came back and what is new take turns

Everything that came back used to be asked first. Three real players' last month, replayed in the app, showed what that does to someone who stops after ten minutes, about eight positions: from the twelfth day to the twenty-ninth, one of them met no new position at all.

Now one that came back and a new one take turns, until the day's five new ones are done. A Player who tries everything gets the same positions as before, in another order.

- **Simulated,** 30 days of eight positions a sitting, for players with 3, 14 and 42 games a week: 4 new ones in every sitting, where it was 1.8 and none at all in a third of them. Of all the mistakes in their games, they would find 0.4 to 1.0 points more a month after stopping, on average over twelve assumed ways of forgetting, and in the worst of those 1.1 fewer. After 60 days it is 0.5 to 1.8 more, and in the worst 1.8 fewer.
- **The price** is that a position that was missed is asked again about 4 days late in the first month and 11 in the second, and that what came back piles up for such a Player. The longest due comes first and the rest can wait: remembering a position is worth little by itself, because their last 200 mistakes come up again in only 0.8% of later ones. So this is about where ten minutes go, not proof of what is learnt. The main menu names no number above ten.
- **Over half a year** (simulated December 2026, eight positions a sitting) the pile only grows: with 14 games a week about 230 wait on day 90 and 480 on day 180, asked five weeks late on average. Four turns a sitting can't bring back four new positions a day three times each. So the screen says a position "will be back" and names no day; it did, and for such a Player that was true for one promise in eight, two days late included. The mark for a rule was a pile under 30 and nine in ten of the costliest mistakes back on time. Letting a cheap mistake go once a newer one of its kind exists, or calling it fixed after two instead of three when it was never missed, misses it by far (at most 68% on time), and that Player would find 0.2 to 0.7 points fewer of all their mistakes a month after stopping. Keeping only the 30 costliest and asking those first comes close (86 to 89%), but finds 1.1 to 1.2 points fewer, and 3.0 in the worst case. Letting cheap ones go does help the costliest quarter (58 to 59% found, 53% now), at the price of the rest. So nothing is let go.
- **Tried and left out:** two that came back for each new one (2.2 new a sitting), a limit of five that come back a day (a Player who does everything would find 1 to 6 points less), the missed ones first (remembers less), and returning after other waits or twice instead of three times (no better in ten minutes, and worse for a Player who does everything).

## Amendment: a checked reason can end with a question to take along

> **Taken out in December 2026** (ADR 0030). A Haiku judge had liked these questions, but the owner, choosing blind between pairs of explanations, preferred ending on the better move to ending on a question or a habit, three times out of three, and the same comparison showed that such a judge agrees with the owner no more often than a coin. A moment already ends on the better move. What follows is kept for whoever thinks of it again.

What made the Coach's answers more useful in our tests was one closing question to ask before such a move (ADR 0009, in its old text). The checked reason knows which kind of thing went wrong, so code can choose that question with no Coach. Three kinds of reason have one:

| The reason | The question |
| --- | --- |
| It stops guarding a piece or a square | What is this piece guarding? |
| It puts a piece where it can be taken | Who can take my piece on its new square? |
| A piece was already under attack | Is one of my pieces already under attack? |

It stands under the reason in a Review, on the Player's own Mistakes and Blunders, once in a game for each kind: at the one that cost most.

- **Measured** with a blind Haiku judge against the same reason with a question of another kind, because a judge may simply like questions. On 60 mistakes a wrong question added 0.17 of 3 and the fitting one 0.36. On 39 fresh mistakes with the built words, the reason alone scored 1.96, with a wrong question 2.06 and with the fitting one 2.41 (fitting against wrong: +0.35, 95% interval 0.19 to 0.50). No more false claims beyond chance.
- **Two more kinds were tried and left out.** "Can they attack one of my pieces with their next move?" barely beat a wrong question in either run, and too few mistakes had the other kind.
- **Not where the Coach's words stand in the reason's place.** Under them the fitting question was no better than a wrong one (+0.09, interval -0.06 to 0.23): the Coach often gives another reason.
- That a Player asks it in the next game, and blunders less, is not shown.

## Amendment: once it is over, the app asks what the Player's idea was

A second chance says what a move did, and never hears why the Player chose it. We compared three ways to spend ten minutes on the same real mistakes, with 48 simulated Players who each held one or two wrong ideas, such as "guarded means safe" (72 in all):

| | A Coach that leads | Fixed order, the Coach answers | Second chances, no Coach |
| --- | --- | --- | --- |
| Wrong ideas cleared up, Haiku | 83% | 95% | 27% |
| The same on Opus 5.6 at low effort (12 and 24 Players) | 78% | 94% | |
| Coach calls | 11 | 6 | 0 |

The Coach that leads chose the positions and the questions itself and could look with the Engine and Maia-3. It had to clear up a third more than the fixed order to be worth building, and cleared up fewer.

So with a Coach on, once a second chance is over, the screen asks "What was your idea with Bg5?" and the Ask box starts the sentence (ADR 0009).

- **After the answer, never before.** Asking first would say what was played in the game. In the test the thought came first; the Coach answers from the same facts and words either way.
- **About the move that just failed**, when there is one: that thought is fresh. Otherwise about the game's move. A position the Player held and found again has no such move, so nothing is asked.
- **It asks once and nothing waits for it.** `Next position` stays the main button, and without a Coach the screen is unchanged.
- **Not shown:** that real Players answer, or that it changes how they play. The simulated Players fell for the same kind of mistake in new positions a little less often after the fixed order than after no practice (84% against 93%), and no less often than after Second chances without a Coach (87%, a difference chance explains).

## Amendment: other people's positions take the place of a fourth time

"Is my move safe?" is a habit for every move, and the Player's own mistakes teach it badly on their own: each is a place where something did go wrong, and after the second time the Player remembers the position and no longer looks. Positions they have never seen, half of them with nothing wrong, ask for the look itself.

So Second chances has three kinds, in one queue with no new screen or setting:

- **They take turns**: one that came back, a new one of the Player's own, one from other people's games. The Player's own come first, and other people's stop once eight positions were tried that day, about ten minutes. When little of the Player's own waits, other people's fill the eight. A Player with no games yet gets eight on their first evening.
- **Nothing is asked on a fourth day.** The third is the last, fixed or not. Other people's are asked once.
- **Half have a trap**: a move that players of that rating often play and that costs a Mistake or more. In the other half none of the usual moves loses much. The question is the same as ever and doesn't say which it is. After the answer the screen does, and names the source.
- **They are never the Player's mistakes**: not in the mistake rate, in what is fixed, in the play questions, the Profile or the counts of use. The main menu's card shows only the Player's own; its line under Second chances counts both.

**In the app,** 30 days of eight positions with four Players' real games (none new, 3, 14 and 42 a week): three new, three that came back and two of other people's a sitting, where it was four and four. Nobody met one of other people's twice or one of their own a fourth time. For the Player with 14 games a week 46 waited to come back on day 30 instead of 97. **Simulated** over 90 days, 116 instead of 274, asked 14 days late instead of 19.

**The price:** one new position of the Player's own fewer in ten minutes, and what was still missed on the third day is let go.

**Tried and left out:** other people's only once the Player's own are done, which for anyone who plays every day is never; other people's in every second place of what came back, which leaves 247 waiting on day 90; and the limit of three days with nothing new in its place.

**Not shown:** that it makes anyone hang fewer pieces. It rests on two assumptions, that the habit can be practised and that new positions practise it better than known ones. How the positions were chosen and checked: `docs/research/new-positions.md`.
