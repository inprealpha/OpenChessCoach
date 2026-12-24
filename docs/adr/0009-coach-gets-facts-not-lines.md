# The Coach gets facts read off the Engine's lines, not only the lines

A raw Engine line shows best play from both sides and hides the why: what a move takes or attacks, what it leaves to be taken, what the reply wins. Given only lines, the Coach has to work the chess out itself, which language models do badly, and it then teaches whatever it guessed (ADR 0002). So before each Coach call an explainability layer (`packages/shared/src/coach/explain.ts`) reads facts off the board and the Engine lines the desktop already has, and the brief carries them beside each move: `does`, what the move does on the board (what it takes, attacks two at once, leaves to be taken, stops guarding, and the like), and `result`, what the forcing moves right after it lead to, in material or a mate. The Coach is told to build on these and never to work out captures, attacks or material itself.

A wrong fact is worse than none, because the Coach repeats it with confidence. Every fact is the board as it stands or what happens in an Engine line, and three rules keep them true:

- A board fact that could be beside the point (a piece that can be taken, an attack, a double attack, a skewer) is stated only when the Engine's line after the move soon takes that piece.
- Material is counted only over the forcing sequence right after the move (captures, checks, answers to a check), never deep in a line, where the Engine's moves are a guess. It is stated only when it is at least a piece's worth, the Engine's score leans the same way, and counting a little further into the line doesn't undo it.
- A mate is stated with its moves, so it is plain which move the count starts from.

## Consequences

- The layer adds no Engine searches: it reads the lines the brief already has, in a few milliseconds. (Live Coaching and Hints no longer call the Coach: see the last two amendments.)
- A Why Question that names a move the Engine didn't list ("Why not Nxe5?") is the one place the desktop searches for the layer: it grades that move, at most two of them, so the brief has its line and facts beside the candidates, marked `asked`.
- Each fact is typed and names its pieces and squares, so it can later be drawn on the board as well as said.
- Facts are tested on real positions: the Lichess puzzles' own solutions and the golden games (`packages/shared/test/explain.test.ts`), including a check that quiet, sound moves in real games get no tactical claim at all, and every failure the adversarial reviews found.
- The layer was tuned on a fixed set of 20 positions, the Coach's answers judged claim by claim against the Engine, and checked once on 5 positions held out from the tuning. A threat search after each key move and a list of pieces that can be taken were tried and dropped: they were never the main reason and needed the most rules to keep true.

## Amendment: the Coach chooses the main point (#32)

A Review's key moment can be true in every sentence and still miss the point. In a friend's game, 7. Qe5+ left Black three ways to block the check, and 7... Be7 was the Blunder because the bishop on f8 was the only guard of g7. The brief said only that Be7 "brings the bishop out from its starting square" and "leaves Black's pawn on g7" to be taken, so the Coach wrote about development and a loose pawn and never said Black was in check or why g7 fell. The facts layer had decided what mattered, and the Coach could only repeat it.

So the facts still decide what is true, and the Coach now decides what matters:

- **The Coach picks the one main reason** a move got its Move Grade and builds the explanation around it, leaving out true facts that don't serve it. The facts come in no order of importance. It may say what anyone can see on the board without working anything out: whose move it is, that a side is in check, where a piece stands. Everything a move takes, attacks, allows, wins or loses still comes only from the facts or, with Think deeper (ADR 0010), the Engine's answers.
- **Two facts the layer lacked.** A move made in check `answers-check`: it blocks the check, moves the king out of it, or takes the checker, naming the checking piece; such a move is not called development, which points the wrong way. And when a move leaves one of its own pieces to be taken that the moved piece guarded before, the `leaves` fact says so (`unguarded`): "stops guarding Black's pawn on g7, leaving it where White's queen on e5 can take it". The cause used to be dropped whenever the result was already said.
- **One coach.** To the Player, the Coach and the Engine are one system, so the Coach says "the best move was Qe7", not "the Engine prefers Qe7". It names the Engine only when that is the honest reason: a disputed Move Grade, a best move a person would hardly find, a best move with no simple reason, or a move the brief doesn't cover.
- **A beginner gets one idea**: the main reason and the better move, without the other candidates' Move Grades or a tempting move that isn't the trap the moment is about.
- **Winning Chances in the brief are numbers only** ("68%", with the side they belong to). Given the screen's whole label, the Coach copied it into its sentence: "your winning chances went from Black's winning chances: 68% to …". The evaluations beside Winning Chances on every screen are now from White's point of view, as most chess sites show them, whichever side the Winning Chances are for.

## Amendment: the fact itself says the cause (#210, PR 213)

Judged on real mistakes, about one Coach answer in four gave a wrong reason although every move and square in it was right. Three kinds made up most of them, and the facts fed all three: "takes White's bishop on d5" with no word that c4 takes back, so a trade was told as a lost piece; "leaves e4 where d5 can take it" when that was so before the move, so the move was blamed for it; and no word that a better move's piece can be taken where it lands, so it was called safe. Adding a caveat beside such a fact did nothing. Changing the fact did. So:

- **A capture says what it comes to.** When the line takes back on the same square, `takes` names what takes back and what it takes. "An even trade" is said only when everything both sides take over the counted moves is equal and a little further into the line it still is. A reply is counted from the capture it answers.
- **A danger the move didn't cause is said as such.** A piece the same taker could take before the move is something the move "does nothing about", not something it "leaves". When the better move leaves it to the same taker too, it isn't the difference and is left out. That nothing defends a piece is said only where a guard would have mattered.
- **One board fact without the line's confirmation.** Rule one above has an exception: when the piece of the move the Coach recommends can be taken where it lands and the line declines, the brief says so ("lands on d5, where Black's pawn on c6 can take it"). It is what the board shows, and it says nothing about who would profit.
- The prompt says the same in one rule: taking isn't winning, a trade is a trade, and a danger that was there before wasn't caused by the move.

## Amendment: Live Coaching keeps the better move back (#190)

In an Engine Game the Player may take a Mistake back. The Coach used to name the better move beside that button, and the board drew it, so taking the move back only meant copying it. Live Coaching now says what the move allows and leaves the better move for the Player to find, as Second chances do (ADR 0016) and as a Lesson does after a move that isn't its own (ADR 0012).

- **The brief leaves it out**, rather than asking the Coach not to say it: no candidates, no moves in the move's `result`, and each reply's line stops before the Player would play a move graded Best or Good where they went wrong. The rest of the line stays, and so does what takes the reply back when that is not such a move, because without them the Coach called a trade a lost piece.
- **A move can fail for what it misses.** When it loses nothing itself but the best move would have mated or won material, the brief says only that (`missed`), without the piece or the move.
- **`Show me` and `Carry on` name the better move** from the browser Engine's search that graded the Player's move (ADR 0007), with a reason only when the board and the line confirm one. Neither calls the Coach.
- **Without a Coach it works the same way.** The game stops, says what the move allows, and keeps the better move back. Where nothing shows why, it names the reply. It does the same when a Coach can't answer. Before, a Player without a Coach heard nothing about a lost queen until the game was over.

## Amendment: Live Coaching says what is confirmed itself, and asks the Coach for the rest (#246)

Live Coaching made a Coach call on every Mistake and Blunder and took about 7 to 8 seconds to say one or two sentences, mostly the same facts in other words. The app now says those facts itself (`whatItAllows` in `packages/web/src/score/reasons.ts`), from the browser Engine's search that graded the move and a few searches of one line each. It asks the Coach only when they show no reason.

- **What counts as a reason:** a piece left to be taken, what the reply attacks or threatens, and what the line wins by the reply's next move. Material that goes later than that is left out, because the Player can't see it coming, and a missed chance is left to the Coach's brief (`missed`), which says it better.
- **The better move stays back.** A sentence that would name a move graded Best or Good where the Player went wrong is left out, its line in brackets first.
- **Measured** on 60 fresh mistakes from Lichess games, blind, on Haiku: as useful as asking the Coach every time (1.45 against 1.43 of 3; the difference is between -0.12 and +0.15), with 34 of the 60 calls gone. False claims were flagged in 11% of the answers against 15%, but reading them by hand found no clear difference.
- **Silence was tried and dropped.** Where no fact explains a move, naming only the reply was less useful than the Coach (0.7 against 1.1 of 3 here, 1.1 against 1.4 in a Review), so the Coach still answers those.

## Amendment: the Coach answers the Player's own thought

The Engine's facts say what a move does. They can't say why the Player chose it, and only the Player knows. So on their own Mistake or Blunder in a Review the Ask box starts their sentence, "I played 12. Bg5 because…", and the `why` instructions tell the Coach to answer that thought first: which part of it is true, or which fact it had wrong, then what the reply does that it left out, and last one short question to ask before such a move (since replaced by the better move, see the last amendment).

Measured on 60 mistakes from real games with two simulated thoughts each, Haiku as the Coach and as a blind judge. The Coach settled the thought in 64% of answers when it was told it, 19% when it wasn't and 12% in the Review's own explanation. Today's Why Question already managed 62%; what the new instruction added is usefulness, from 1.97 to 2.56 out of 3, nearly all of it from the closing question. False claims stayed within noise (9% and 11% of answers flagged; 5 really wrong in each, read by hand).

- **The same Why Question, not a new job.** A separate short prompt was just as good at the thought but made more false claims, so it was dropped.
- **Nothing is stored beyond the conversation and no profile is made of it.** Simulated thoughts can't show whether what a Player says repeats from game to game.
- **It stays an invitation.** Whether Players will answer, and whether they learn more when they do, is not known. Without a Coach the Review is unchanged.

## Amendment: the one thing the Player missed, then the better move

The Coach had more to say than a Player can use. Its Review moments ran to about 50 words and named three or four moves, and both they and Why Questions ended on a question or habit to remember. In a blind comparison of real answers the owner chose the ending on the better move over the habit in 3 of 3 pairs, and asked for a short reason plus the better move. One person and few pairs: a direction, not proof.

- **A Review moment** says the one thing on the board the Player did not see, as something that happens, then which move was better and how it deals with exactly that. 40 words at most, and at most one other move named.
- **An answer to the Player's own thought** still settles the thought first, and ends on the better move instead of a question to ask before such a move. The question had raised a Haiku judge's usefulness score (1.97 to 2.56 above). That judge agreed with the owner on 10 of 17 clear pairs, about a coin toss, so it is now used to find faults and not to choose between two sensible versions.
- **No separate cue to "spot next time".** The brief marked a sound move that Maia-3 thought players 300 points stronger would choose more often, and the Coach taught how to spot it. It was a second habit in the same answer and a second Maia-3 run for each question, so both are gone.
- **More facts didn't help.** Adding the opponent's last move and threat, or the same reply played after the better move, told the main reason no more often (78% and 81% of 36 mistakes, against 79%). What the Coach is told to leave out changed more than what it is given.

Measured on fresh mistakes from real games, with the reason for each written down before any answer was read and false claims read by hand. Before and after:

| | Opus 5.6, low effort (28 mistakes) | Haiku 5.5 (53 mistakes) |
| --- | --- | --- |
| Review moment: words | 57, 37 | 46, 34 |
| tells the main reason | 25, 22 | 35, 42 |
| explains the better move | 27, 26 | 35, 39 |
| really false claims | 0, 0 | 3, 3 |
| Answer to a (simulated) thought: words | 97, 77 | 77, 60 |
| settles the thought | 25, 27 | 36, 36 |
| explains the better move | 26, 27 | 31, 40 |

Beyond chance are the words, Haiku's main reason in a Review moment and its better move in a Why Question; the rest is not. An earlier round of 53 mistakes on Opus 5.6 told the main reason in 87% before and 84% after. So the answers are a fifth to a third shorter and say about as much of what matters. Whether Players learn more from them is not known.

## Amendment: Winning Chances only when the Player asks for a number

The Coach was told to leave Winning Chances out of an answer unless asked, and it still recited them ("your winning chances went from 82% to 26%"). The screen shows them already, and an unasked percentage takes the place of a reason. So a Why Question about a move has the numbers in its brief only when the question, or a Wish (ADR 0031), asks for one. Otherwise the brief says who stands better in a word, worked out from the Engine's score: "White is winning", "the game is about level".

Measured on 100 mistakes from real games with a question that isn't about numbers (why it was bad, what was better, what the Player was thinking), and on questions written by a model in the voice of ordinary players:

| | before | after |
| --- | --- | --- |
| Haiku 5.5: answers with a number nobody asked for, of 100 | 19 | 0 |
| says why the better move is better | 95 | 96 |
| really false claims, read by hand | 9 | 5 |
| words | 66 | 65 |
| "who's winning now?", "how bad was that?": answered, of 60 | 60 | 60 |
| wrong about who stands better, of 60 | 1 | 0 |

The false claims are within chance. Opus 5.6 at low effort never recited the numbers before (0 of 40), and answers as well after (20 ordinary questions and 20 about who stands better).

- **A word, not nothing.** With the numbers simply left out, the Coach guessed who stood better from the Move Grade, and told a Player at 94% that the game was lost.
- **A word list finds the questions about numbers**, not the Coach: percent, chances, odds, score, eval, points, how much, how many. It found 39 of 40 new ones. A question it misses is answered with the word.
- **Not a firmer instruction.** One more sentence in the prompt left the numbers in 5 of 100 answers and made every answer about 5 words longer.
- Questions about a position with no move, key moments and Live Coaching are unchanged.

## Amendment: Live Coaching no longer asks the Coach

Where neither the board nor the Engine's line showed why a move failed, Live Coaching asked the Coach (#246). The brief held no reason either, and the instructions told the Coach to end with a short question about the reply, so most of those texts were a quiz: "What do you think Bb5 is preparing?" The Player had just been told that something was wrong and was asked to say what.

- **The app says the rest too.** After `whatItAllows` and `whatItMisses` come the reasons a wrong try in a Second chance gets (`whyTryFails`): what the reply takes, a pawn that was there to win, or that nothing is lost but there is something better. Where they are silent, or would name a sound move, it is the reply. Then where that leaves the Player: "White went from better to level."
- **Measured** on 40 fresh Mistakes and Blunders from Maia-3's games, each one's point written down before any text was read: 11 faulty texts with the Coach on Haiku, 14 without a Coach, 6 this way, in 14 words instead of 18. One reader, an AI, looking for faults only.
- **This reverses "Silence was tried and dropped" above.** That rested on an AI judge of usefulness, and in this project such a judge matched the owner's own blind picks no better than a coin. It also compared the Coach with the reply's name alone.
- **The Coach job `live` is gone**, with its brief and instructions. Live Coaching costs no Coach call and works the same with the Coach off.

## Amendment: the app gives the Hint itself

A Hint was a Coach call on Haiku. Read as a player would, about half of them gave the move away or said only "Look at every check, capture and threat". A Hint has one job: to say what to look at. The board and the Engine's line show that.

- **What a Hint says**, the first of these that applies: you are in check; you can force mate; something can be taken; a check does something; a piece of yours needs saving; two of theirs can be attacked at once; what the move goes after or stops; and, for a quiet move, the piece, pawn or file it is about (`packages/web/src/lib/hint.ts`).
- **It never names the move or the square it goes to.** The guard that took moves out of the Coach's Hints is gone with them.
- **Measured** on three sets of 40 fresh positions, each one's point written down before any text was read. On the last set 2 of the app's 40 Hints were faulty; the mark was 6. The Coach had 21 faulty on each of the two sets it was read on. That was before its instructions were shortened (ADR 0035), after which it gave the move away less often (1 in 30); its Hints weren't read again, because the app's are nearly faultless, free and instant. One reader, an AI, who also wrote the rules (`docs/research/hints.md`).
- **The Coach job `hint` is gone**, with its brief, instructions and guard. A Hint costs no Coach call, shows at once and is the same with the Coach off. Every quality now has one model.
