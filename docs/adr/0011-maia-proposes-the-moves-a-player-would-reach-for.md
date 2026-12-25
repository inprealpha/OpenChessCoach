# Maia-3 says which moves people would play; the Engine still judges them

The Engine ranks moves by strength. It can't tell which move a person would play. For that the app needs something that has watched people.

Maia-3 is a neural network trained only to predict human moves (CSSLab, University of Toronto). On real Lichess moves made in 1 to 3 seconds it guessed them better than Haiku, Sonnet, Opus and Maia2 (`docs/research/human-move-prediction.md`). When the quick move was a mistake, Maia-3's first guess was that move 41% of the time, and its first three held it 69% of the time. Opus managed 25% and 54%. Its smallest model was as good as its largest.

So the app uses the smallest one, 5M, and the Engine grades each move before anything is said about it. ADR 0002 is unchanged.

The text before 24 December 2026, with every table, is in git: `git show 166ba7b2:docs/adr/0011-maia-proposes-the-moves-a-player-would-reach-for.md`.

## In the Coach

When a Player asks why and the app or the Coach looks at a position with the Engine (ADR 0028), the answer says which moves people at the Player's level play there, and how many of them do. That is all the Coach gets from Maia-3.

Until 25 December 2026 it also got up to three "tempting moves" with every Why Question and every key moment, graded and explained. The evidence was 18 positions on Sonnet. In 240 later answers Opus named one of them 3 times. Without them, 120 answers on Opus and 120 on Haiku missed the point as often as before (54 of 240 both times), and fewer said something false (37 against 48). So they went.

## What Maia-3 reads

- **The game's last 8 positions**, because they improve its guesses. For a position set up by hand it reads that position alone and guesses less well.
- **A rating on the Lichess blitz scale**, which it learned from: the Player's blitz rating, otherwise their rapid rating, otherwise the level read from their Engine Games (`docs/research/level-from-moves.md`), otherwise 1500. Chess.com ratings are converted with ChessGoals' comparison (July 2026, <https://chessgoals.com/rating-comparison/>), and below its lowest rows with those players' own moves (`docs/research/low-ratings.md`). The opponent is taken to have the same rating.
- **Whose game it is.** A game the owner didn't play is told by colour, "White" or "Black", never "you". Pitching a Review at the rating in the game's record was tried and dropped: readers couldn't tell the answers apart.

## How it runs

- On the desktop, in a few milliseconds a position, with our own small runner (ADR 0023). It costs no Coach call.
- The desktop downloads the model in the background from a file we host, pinned by address, size and SHA-256.
- Without it the Coach isn't told what people play. No other service is asked instead, because that would send a position to a provider the Player didn't choose.
- Verify mode uses a fixed list of moves, so a run always gives the same result (ADR 0006).

## Licence

Maia-3's code is AGPL-3.0. Its weights have no licence of their own, and the model card points to the repository for both, so we treat the weights as AGPL-3.0. Abir accepted this on 28 October 2026.

- The app has none of Maia-3's code. The authors' Python was used once to convert the weights.
- Anyone who uses the app over a network, such as a phone on the Wi-Fi, must be offered its source. The repository is public, and Settings links to it.
- Hosting the converted weights passes them on, so the licence text goes with them (`THIRD_PARTY_NOTICES.md`).
- Maia2 (MIT) is the way out if the AGPL becomes a problem. It is almost as good.
