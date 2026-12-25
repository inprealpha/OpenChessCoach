# The Coach gets facts read off the Engine's lines, not only the lines

An Engine line shows best play from both sides and hides the why: what a move takes, what it leaves to be taken, what the reply wins. Given only lines, the Coach works the chess out itself. Language models do that badly, and then teach what they guessed (ADR 0002).

So code reads facts off the board and off the lines the desktop already has (`packages/shared/src/coach/explain.ts`), and the brief carries them beside each move: `does`, what the move does on the board, and `result`, what the forcing moves right after it lead to. The Coach builds on these and never works out captures, attacks or material itself.

This page says what holds since 24 December 2026. The text before it, with each change and all its numbers, is in git: `git show 166ba7b2:docs/adr/0009-coach-gets-facts-not-lines.md`.

## What makes a fact true enough to say

A wrong fact is worse than none, because the Coach repeats it with confidence.

- **An attack, or a piece that can be taken, is said only when the Engine's line soon takes that piece.** One exception: when the piece of the recommended move can be taken where it lands, the brief says so, because the Player sees it on the board.
- **Material is counted only over the forcing moves right after the move**, never deep in a line. It is said when it is a piece's worth, the Engine's score agrees, and counting a little further doesn't undo it.
- **A capture says what it comes to.** When it is taken back, the fact names what takes back, and says "an even trade" only when it is one. Without that, trades were told as lost pieces.
- **A danger that was there before the move isn't blamed on it.** The move "does nothing about it". When the better move leaves the same danger, it isn't said at all.
- **A move made in check is the answer to the check**, not development. A move that stops guarding a piece says so, because that is the cause.

Changing a fact worked. Putting a warning beside a misleading fact did not.

## What is code's and what is the Coach's

- **The facts say what is true. The Coach says what matters.** It picks the one thing the Player missed, then the better move and how it deals with exactly that. It leaves out true facts that don't serve this. Code that chose the main reason was tried and named the wrong one too often.
- **More facts didn't help.** The opponent's last move, their threat, or the same reply after the better move told the main reason no more often (78% and 81% of 36 mistakes, against 79%).
- **Only the Player knows why they played a move.** On their own Mistake or Blunder the Ask box starts their sentence, "I played 12. Bg5 because…", and the Coach settles that thought first. Told the thought, it settled 64% of them; not told, 19%. It stays an invitation: nothing waits for it, and nothing of it is kept beyond the conversation.
- **A Player who is wrong about the board is told so.** "Nothing guards a6", when a pawn does. A first Why Question carries who attacks and guards the squares the Player names, read off the board. On 47 fresh wrong thoughts Haiku put 46 right (13 without these facts) and Opus 47 (36). No true thought was denied. The instruction alone did half as much on Haiku. The thoughts were invented; of 28 by real people, mostly about where a line leads, Opus put 27 right (25), Haiku 21 (17).
- **Winning chances only when the Player asks for a number.** The brief then has them. Otherwise it says in a word who stands better, worked out from the Engine's score. An instruction to leave the numbers out didn't do it: Haiku still recited them in 19 of 100 answers, and in none once they were out of the brief. With no word either, the Coach guessed, and told a Player at 94% that the game was lost.
- **A Why Question that names other moves** gets them graded by the desktop's Engine first, two at most, so the brief has their facts too.

## Where the app speaks itself

Hints were Coach calls, and so was Live Coaching. The same facts, said by the app, are free, instant and the same without a Coach.

- **Live Coaching** says what a Blunder allows, and never the better move, because the Player may take the move back and look again. `Show me` and `Carry on` name it. On Opus the Coach writes the sentence (25 December 2026): on 60 fresh Blunders 3 missed the point, where the app's own words miss 21 to 26 of 60 and Haiku's 26. It reads only the Engine's lines, because with the whole brief it missed 12. While the Player looks for the answer the sentence may take its time. Where they wait, the app speaks after 6 seconds. On other models, and without a Coach, the app says it itself.
- **Second chances** ask the same about the Player's own move, once it is checked: why it fails, or why it works (25 December 2026). On 97 fresh tries 5 missed the point; on 30 others the app's own words missed 11 and the Coach's 3. None gave the better move away. The same rules hold: Opus only, the Engine's lines only, and the app speaks after 6 seconds. Where a piece is simply taken, or it is mate, the app's words are enough and no call is made.
- **A Hint** says what to look at, and never the move or its square. On 40 fresh positions 2 of the app's Hints were faulty, and 21 of the Coach's on 40 earlier ones (`docs/research/hints.md`).

## What to doubt

Most of these numbers come from simulated thoughts and from one AI reader that looked for faults. In 17 clear pairs an AI judge agreed with the owner on 10, about a coin toss, so it finds faults here and doesn't choose between two sensible versions. Whether Players learn more from any of it is not known.
