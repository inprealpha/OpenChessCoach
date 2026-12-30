// The Player's ratings as the measure of whether they are getting better, read from the
// games already on the desktop. Counted each time it is asked for, like how they play (player-picture.ts).
import { inRatingOrder, RATING_DAYS, ratingName, ratingStory, type RatedGame, type RatingStory } from '@chess-coach/shared/rating';
import type { GameSource } from '@chess-coach/shared/protocol';
import type { Side } from '@chess-coach/shared/chess';
import { all, one, type Db } from './db.ts';
import { gameRatings, ownersGame, pgnHeaders } from './game-record.ts';
import { getProfile, updateProfile } from './profile.ts';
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

/** One player's rated games at one time control of one site, oldest first. */
interface Rated {
  of: Pick<RatingStory, 'site' | 'pool'>;
  name: string;
  games: RatedGame[];
}

/** One rating for each site and time control: the linked username's, or else whoever has the most games there. */
function ownRated(db: Db): Rated[] {
  const username = getProfile(db).ratingSource?.username.trim().toLowerCase();
  const shown = new Map<string, Rated>();
  for (const r of ratedGames(db)) {
    const other = shown.get(ratingName(r.of));
    if (!other || r.name === username || (other.name !== username && r.games.length > other.games.length)) shown.set(ratingName(r.of), r);
  }
  return [...shown.values()];
}
export const ratingStories = (db: Db): RatingStory[] => inRatingOrder(ownRated(db).flatMap(({ of, games }) => ratingStory(of, games) ?? []));

/** How each rating moved since a day, the most played first: the story of the games since, beside what it was then. */
export function ratingsSince(db: Db, at: number): RatingStory[] {
  return ownRated(db).flatMap(({ of, games }) => {
    const since = games.filter((g) => g.at > at);
    const then = games[games.length - since.length - 1];
    const story = then && since.length ? ratingStory(of, [then, ...since]) : null;
    if (!story) return [];
    // Too early to judge is no reason to leave out what it was.
    return story.verdict === 'early' ? [{ ...story, then: then!.rating, since: then!.at, games: since.length }] : [story];
  }).sort((a, b) => b.games - a.games);
}

/** Rated games that say what the Player plays now. */
const LATELY = 50;

/**
 * Keeps the linked account's rating what it is after its newest games. The site was only asked for it when
 * the account was linked, and Maia-3, the next Lesson and the opponent's strength go by it.
 */
export function followRating(db: Db): void {
  const { ratingSource: account } = getProfile(db);
  const linked = one<{ pool: string | null; blitz: number | null }>(db, 'SELECT pool, blitz FROM rating_pools WHERE id = 1');
  if (!account || !linked?.pool) return;
  const own = ratedGames(db).filter((r) => r.of.site === account.site && r.name === account.username.trim().toLowerCase());
  const now = (pool: string) => own.find((r) => r.of.pool === pool)?.games.at(-1)?.rating;
  // Somebody who had only played blitz when they linked their account, and now plays rapid.
  const rapid = account.site === 'lichess' ? 'rapid' : 'chess_rapid';
  const lately = own.flatMap(({ of, games }) => games.map(({ at }) => ({ at, pool: of.pool }))).sort((a, b) => b.at - a.at).slice(0, LATELY);
  const pool = lately.filter((g) => g.pool === rapid).length > LATELY / 2 ? rapid : linked.pool;
  const rating = now(pool) ?? getProfile(db).rating;
  const blitz = now(account.site === 'lichess' ? 'blitz' : 'chess_blitz') ?? linked.blitz;
  if (rating) updateProfile(db, { rating: { ...account, rating, pool, ...(blitz ? { blitz } : {}) } });
}

function ratedGames(db: Db): Rated[] {
  const profile = getProfile(db);
  const copies = copiesOf(db);
  const rows = all<Row>(db, `SELECT id, source, substr(pgn, 1, 2000) AS pgn, white, black, player_side, played_at FROM games
    WHERE source NOT IN ('sample', 'engine') AND date_known = 1
      AND julianday(played_at) >= julianday((SELECT MAX(played_at) FROM games WHERE source NOT IN ('sample', 'engine'))) - ?
    ORDER BY played_at, id`, 2 * RATING_DAYS);
  const ratings = new Map<string, Rated>();
  for (const g of rows) {
    if (copies.has(g.id) || !ownersGame(profile, g)) continue;
    const { site, pool, casual, [g.player_side]: rating } = gameRatings(g);
    const headers = pgnHeaders(g.pgn);
    if (!site || !pool || !rating || casual) continue;
    // Lichess writes the rating before the game and how far the game moved it; chess.com the one after.
    const moved = Number(headers[g.player_side === 'white' ? 'WhiteRatingDiff' : 'BlackRatingDiff']) || 0;
    // By name too: a friend's games fetched from the other site are not one rating with the Player's.
    const name = g[g.player_side].toLowerCase();
    const key = `${site} ${pool} ${name}`;
    const kept = ratings.get(key) ?? { of: { site, pool }, name, games: [] };
    kept.games.push({ at: Date.parse(g.played_at), rating: rating + moved });
    ratings.set(key, kept);
  }
  return [...ratings.values()];
}
