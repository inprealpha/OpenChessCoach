# Maia-3 proposes the moves a Player would reach for; the Engine still judges them

A Player often goes wrong with the obvious move, the one that jumps out at a glance. To warn about it, the Coach has to know which move that is. The Engine can't tell: it ranks moves by strength, not by how tempting they look.

Maia-3 is a neural network trained only to predict human moves (CSSLab, University of Toronto). On real Lichess moves made in 1 to 3 seconds it guessed them better than Haiku, Sonnet, Opus and Maia2 (`docs/research/human-move-prediction.md`). When the quick move was a mistake, Maia-3's first guess was that move 41% of the time, and its first three held it 69% of the time. Opus managed 25% and 54%. Its smallest model was as good as its largest.

So the smallest one, 5M, proposes the moves, and the Engine grades each one before the Coach talks about it. ADR 0002 is unchanged.

The text before 24 December 2026, with every table, is in git: `git show 166ba7b2:docs/adr/0011-maia-proposes-the-moves-a-player-would-reach-for.md`.

## In the Coach

- **Why Questions and a Review's key moments get up to three tempting moves**, only when it is the Player's turn. A Lesson turn gets none: it already has how often players choose each move (ADR 0005).
- The Coach calls one "a move many players would reach for here". It never says that this Player will play it, or how it was picked.
- When a brief is too long, these moves are cut first.

With them, the real Coach named the move the player had actually made in 7 of 12 answers instead of 4, with no more errors of its own (18 positions, on Sonnet).

## What Maia-3 reads

- **The game's last 8 positions**, because they improve its guesses. For a position set up by hand it reads that position alone and guesses less well.
- **A rating on the Lichess blitz scale**, which it learned from: the Player's blitz rating, otherwise their rapid rating, otherwise the level read from their Engine Games (`docs/research/level-from-moves.md`), otherwise 1500. Chess.com ratings are converted with ChessGoals' comparison (July 2026, <https://chessgoals.com/rating-comparison/>), and below its lowest rows with those players' own moves (`docs/research/low-ratings.md`). The opponent is taken to have the same rating.
- **Whose game it is.** A game the owner didn't play is told by colour, "White" or "Black", never "you". Pitching a Review at the rating in the game's record was tried and dropped: readers couldn't tell the answers apart.

## How it runs

- On the desktop, in a few milliseconds a position, with our own small runner (ADR 0023). It costs no Coach call.
- The desktop downloads the model in the background from a file we host, pinned by address, size and SHA-256.
- Without it the Coach answers without tempting moves. No other service is asked instead, because that would send a position to a provider the Player didn't choose.
- Verify mode uses a fixed list of moves, so a run always gives the same result (ADR 0006).

## Licence

Maia-3's code is AGPL-3.0. Its weights have no licence of their own, and the model card points to the repository for both, so we treat the weights as AGPL-3.0. Abir accepted this on 28 October 2026.

- The app has none of Maia-3's code. The authors' Python was used once to convert the weights.
- Anyone who uses the app over a network, such as a phone on the Wi-Fi, must be offered its source. The repository is public, and Settings links to it.
- Hosting the converted weights passes them on, so the licence text goes with them (`THIRD_PARTY_NOTICES.md`).
- Maia2 (MIT) is the way out if the AGPL becomes a problem. It is almost as good.
