// The Player's ratings as the measure of whether they are getting better (ADR 0025), read from the
// games already on the desktop. Counted each time it is asked for, like a play question (ADR 0020).
import { inRatingOrder, RATING_DAYS, ratingStory, type RatedGame, type RatingStory } from '@chess-coach/shared/rating';
import type { GameSource } from '@chess-coach/shared/protocol';
import type { Side } from '@chess-coach/shared/chess';
import { all, type Db } from './db.ts';
import { gameRatings, ownersGame, pgnHeaders } from './game-pitch.ts';
import { getProfile } from './profile.ts';
import { copiesOf } from './second-chances.ts';

interface Row {
  id: number;
  source: GameSource;
  /** The PGN's start, which holds its headers: a year can be thousands of games. */
  pgn: string;
  white: string;
  black: string;
  player_side: Side;
  played_at: string;
}

export function ratingStories(db: Db): RatingStory[] {
  const profile = getProfile(db);
  const copies = copiesOf(db);
  const rows = all<Row>(db, `SELECT id, source, substr(pgn, 1, 2000) AS pgn, white, black, player_side, played_at FROM games
    WHERE source NOT IN ('sample', 'engine') AND date_known = 1
      AND julianday(played_at) >= julianday((SELECT MAX(played_at) FROM games WHERE source NOT IN ('sample', 'engine'))) - ?
    ORDER BY played_at, id`, 2 * RATING_DAYS);
  const ratings = new Map<string, { of: Pick<RatingStory, 'site' | 'pool'>; games: RatedGame[] }>();
  for (const g of rows) {
    if (copies.has(g.id) || !ownersGame(profile, g)) continue;
    const { site, pool, [g.player_side]: rating } = gameRatings(g);
    const headers = pgnHeaders(g.pgn);
    if (!site || !pool || !rating || /^casual/i.test(headers.Event ?? '')) continue;
    // Lichess writes the rating before the game and how far the game moved it; chess.com the one after.
    const moved = Number(headers[g.player_side === 'white' ? 'WhiteRatingDiff' : 'BlackRatingDiff']) || 0;
    // By name too: a friend's games fetched from the other site are not one rating with the Player's.
    const key = `${site} ${pool} ${g[g.player_side].toLowerCase()}`;
    const kept = ratings.get(key) ?? { of: { site, pool }, games: [] };
    kept.games.push({ at: Date.parse(g.played_at), rating: rating + moved });
    ratings.set(key, kept);
  }
  return inRatingOrder([...ratings.values()].flatMap(({ of, games }) => ratingStory(of, games) ?? []));
}
