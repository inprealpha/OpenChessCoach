# Your rating

Whether the Player is getting better, from their linked account's rating over a year, beside how far luck alone
moves a rating (ADR 0025). No Coach call and no Engine.
Reached from `Player Profile` (`#/profile`), the region `Your rating`.

## Sub-features

- **The number and the line.** The site's own rating after the last game, and a line over the year up to it. The grey
  band is how far luck alone would have moved it. Pointing at the line, or touching it, shows that day's rating.
- **The verdict** (`data-testid="rating-verdict"`): `You’re getting better.` or `You’ve slipped.`, with `probably` when the change
  is only just past luck, `No clear change.` or `Too early to say.` (50 games at one time control in a year; more on a new account).
  Under it, the change, the number of games and what luck does.
- **A dip.** Some 40 points below a best of the last 100 games and three months, it says how far, since when, and how
  far half of all players and one in ten fall in any 100 games.
- **Other time controls and the other site** are rows under it; a tap shows that one.
- **No linked account:** the region says how to get an answer.
- **The past year.** The first look brought in 30 days. Asking for the rating (`play.rating`) fetches the rest, once,
  and the region says so and follows along.

## Drive

The recorded sites have too few games. The journey has a stand-in Lichess that serves a year of them:
`npx playwright test e2e/journeys/rating.spec.ts`. By hand, import a PGN with 60 rated games or more in the linked
account's name, with `UTCDate`, `WhiteElo`, `BlackElo` and, for Lichess, `WhiteRatingDiff` and `BlackRatingDiff`.

## Proof

- `play.rating` returns one story for each site and time control. `coach_calls` stays empty.
- The `meta` row `look:<site>:<username>` has `past`, whose `from` has reached `until` once the year is in. Opening the
  Player Profile again asks the site for nothing.

## Gotchas

- Casual games, copies and a friend's games don't count. Games the Player played inside the app have no rating.
- Lichess writes the rating before the game in its headers, with the change beside it; chess.com writes the one after.
