# Let the player draw the move that was impossible

A chess interface usually rejects an illegal move before the coach can learn from it. In a private postgame review, let the player sketch the line they expected, including a move they now know is impossible. Keep the game state legal. Save the attempted move separately, with its origin, and ask what had to be true for their idea to work.

## Two conversations changed the lesson

In a [simulated review](exchanges.md), Black took a queen in Légal’s trap. “The queen’s got to be worth walking my king a bit” sounded like a material judgment. One question changed the lesson.

> After ...Ke7, what was the last move or square you actually pictured in the game?

Black had seen **both checks** and was counting on ...Kd7. In 6.Bxf7+ Ke7 7.Nd5#, the knight giving check came from c3. The knight already on e5 covered d7. Asked to place both knights, the player corrected the escape without seeing an engine line.

**Give them a board where their own answer works.** Substitute 5.Ng5 for 5.Nxe5 and replay the same moves. After 7.Nd5+, ...Kd7 is the sole legal reply. All four alternatives by the f3 knight made d7 legal. Only 5.Ng5 made it the sole escape. That change also leaves a pawn on e5, so study 2 supplies a stricter equal-material pair.

On the other side of a related position, White had already anticipated ...Nxe5. They stopped counting at Qxg4. “You’re Black now. What would you play?” elicited ...Nxg4. If a pawn takes on e5 instead, White’s idea works for one move. In a third case, a knight on e5 attacks g4 but cannot take the queen because a rook pins it to the king.

These are two AI role-plays. The prompts and counterexamples demonstrate a possible conversation. Neither exchange measures learning.

## What to remember

Record one player-confirmed prediction, the evidence that challenged it, the prompt tried and what happened next. Preserve correct branches. Keep initial recall, answers after a cue, and later transfer distinct. A denial, missing recollection or contradictory line blocks the proposed note. The [offline demo](run.md) saves only with consent, offers inspection and deletion, and adapts its next prompt to the earlier response.

The next test for Black uses a rook check with a distant bishop. The test for White changes a rook’s square to turn a pin on and off. Ask before giving a hint. A successful first answer weakens the case for intervention. A failure after a prompt that previously worked is reason to change the teaching method. A repeated diagram earns no fresh evidence.

Use chess rules for legality, Stockfish for move quality and Maia for choosing plausible opponent replies. A language model can clarify the player’s words, then ask them to confirm the interpretation. None of those models knows the player’s reason from the move alone.

## How often does the comparison work?

Across 166 public tournament games, 383 hypothetical king steps failed because one non-checking piece controlled the destination. In 99 cases, one earlier move could change the board by relocating just one piece and add exactly the proposed legal reply. **Four of those newly legal escapes allow an avoidable mate in one.** Say “legal here” until quality is tested separately. Fall back to replaying the original position when no clean comparison exists.

[Audit and reproduction](run.md) · [Six paired studies](study.pgn) · [Dialogue excerpts](exchanges.md)
