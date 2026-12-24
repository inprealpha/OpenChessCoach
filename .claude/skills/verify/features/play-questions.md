# Questions about your play

What a Player wonders about their own play ("Do I throw away won games?"), answered on the desktop by counting
their games (ADR 0020). No Coach call, and no answer is stored.
Reached from `Player Profile` (`#/profile`), the region `Questions about your play`.

## Sub-features

- **The list.** Four questions, always in the same order: won games, pieces left to be taken, the first ten
  moves, long games. A question belongs here only if its answer differs between players (ADR 0020).
  `Am I getting better?` is answered by [Your rating](rating.md).
- **An answer** opens under its question (`aria-expanded`) and is counted when it opens: what was found, the
  Player's numbers with what they would be for a player of their strength, and what that means.
- **Which games.** The Player's own finished games: not the sample, Engine Games, copies or a friend's. Results
  come from up to 1,000 rated games. The moves come from the newest 100, which the desktop's Engine looks
  through at its quick depth when such a question opens. The answer says how far it is and follows along.
- **Play one of these positions again** opens the newest position of that kind that Second chances can offer now.

## Drive

Import about a dozen rated games with the linked account's name in them (the journey has a set), open
`#/profile`, and open one question about results (`Do I do worse in long games?`) and one about the moves (`Do I leave
pieces to be taken?`).

## Proof

- After a question about results, `game_turns` has no new rows; after one about the moves, one row a game, and
  reopening it adds none. `coach_calls` stays empty.
- `games.delete` changes the numbers of the next answer. `games.setSide` removes the game's `game_turns` row.

## Gotchas

- Second chances looks through the 40 newest games by itself and fills `game_turns` for them.
