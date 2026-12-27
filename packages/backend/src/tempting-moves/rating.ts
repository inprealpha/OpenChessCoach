// The rating Maia-3 is given. It learned from Lichess blitz games, so it reads a rating on
// that scale. The Player Profile shows the Player's rating from Lichess or chess.com, from the first
// pool they have played (rapid first); the desktop also records which pool that is and their blitz
// rating there. Maia-3 gets, in order:
//   - the Profile's rating when its pool converts soundly: Lichess rapid and blitz as they are, chess.com
//     rapid and blitz converted. So rapid goes before blitz: slow games are what the app is about, and a
//     blitz rating is often from a few games or years ago (docs/research/rapid-or-blitz.md);
//   - else the blitz rating, for somebody who has played no rapid;
//   - else the level read from the Player's Engine Games (player-level.ts);
//   - else, before their first one, 1500: Lichess classical, bullet or correspondence, chess.com daily or bullet, and a
//     rating linked before the desktop recorded its pool.
import { readLevel } from '@chess-coach/shared/player-level';
import type { PlayerProfile, RatingSite } from '@chess-coach/shared/protocol';
import type { Db } from '../db.ts';
import { levelRecord } from '../player-level.ts';
import { getProfile } from '../profile.ts';

type Table = readonly (readonly [number, number])[];

/**
 * chess.com rapid and blitz against Lichess blitz, from ChessGoals' rating comparison (updated July
 * 2026, https://chessgoals.com/rating-comparison/): its two tables keyed on chess.com blitz, with
 * chess.com rapid (N=10,156) and Lichess blitz (N=1,935), joined on that key, every other row. The
 * comparison ends where the first row from it stands (rapid 815, blitz 500). The rows below that were
 * measured: the level at which Maia-3 finds those players' own moves likeliest
 * (docs/research/low-ratings.md).
 */
const CHESSCOM_RAPID_TO_LICHESS_BLITZ: Table = [
  [150, 580], [300, 660], [400, 675],
  [815, 1090], [995, 1225], [1170, 1360], [1340, 1490], [1500, 1620], [1655, 1755], [1800, 1885],
  [1935, 2015], [2055, 2145], [2165, 2275], [2260, 2410], [2340, 2540], [2430, 2745],
];
const CHESSCOM_BLITZ_TO_LICHESS_BLITZ: Table = [
  [150, 640], [300, 770],
  [500, 1090], [700, 1225], [900, 1360], [1100, 1490], [1300, 1620], [1500, 1755], [1700, 1885],
  [1900, 2015], [2100, 2145], [2300, 2275], [2500, 2410], [2700, 2540], [3000, 2745],
];

/** Straight lines between a table's rows, and the nearest row's difference beyond its ends. */
function convert(table: Table, rating: number): number {
  const first = table[0]!;
  const last = table[table.length - 1]!;
  if (rating <= first[0]) return Math.round(rating + first[1] - first[0]);
  if (rating >= last[0]) return Math.round(rating + last[1] - last[0]);
  const upper = table.findIndex(([from]) => from >= rating);
  const [x0, y0] = table[upper - 1]!;
  const [x1, y1] = table[upper]!;
  return Math.round(y0 + ((rating - x0) * (y1 - y0)) / (x1 - x0));
}

export interface PlayerRating {
  rating: number | null;
  site?: RatingSite | undefined;
  /** The site's pool `rating` is from ("rapid", "chess_daily"…); unknown for a rating linked before it was recorded. */
  pool?: string | null | undefined;
  /** The Player's blitz rating on the site, when they have played blitz there. */
  blitz?: number | null | undefined;
}

/** The Player's rating on the Lichess blitz scale Maia-3 learned, by the rules above; undefined where they say 1500, which is no baseline for a comparison. */
export function maiaRating({ rating, site, pool, blitz }: PlayerRating): number | undefined {
  if (rating && site === 'lichess' && (pool === 'rapid' || pool === 'blitz')) return Math.round(rating);
  if (rating && site === 'chesscom' && pool === 'chess_rapid') return convert(CHESSCOM_RAPID_TO_LICHESS_BLITZ, rating);
  if (rating && site === 'chesscom' && pool === 'chess_blitz') return convert(CHESSCOM_BLITZ_TO_LICHESS_BLITZ, rating);
  if (!blitz) return undefined;
  return site === 'chesscom' ? convert(CHESSCOM_BLITZ_TO_LICHESS_BLITZ, blitz) : Math.round(blitz);
}

/** The Player's rating for Maia-3: the linked one, else what their Engine Games show. */
export function knownPlayerMaiaRating(db: Db): number | undefined {
  return lichessRating(db, getProfile(db));
}

/** The same, for a Profile being read. */
export function lichessRating(db: Db, profile: Pick<PlayerProfile, 'level' | 'rating' | 'ratingSource'>): number | undefined {
  const linked = linkedRating(db, profile);
  if (linked) return linked;
  const record = levelRecord(db, profile);
  return record.games.length ? readLevel(record) : undefined;
}

/** The linked rating on that scale, from the Player Profile and the pools the desktop recorded. */
export function linkedRating(db: Db, profile: Pick<PlayerProfile, 'rating' | 'ratingSource'>): number | undefined {
  const pools = db.prepare('SELECT pool, blitz FROM rating_pools WHERE id = 1').get() as { pool: string | null; blitz: number | null } | undefined;
  return maiaRating({ rating: profile.rating, site: profile.ratingSource?.site, pool: pools?.pool, blitz: pools?.blitz });
}
