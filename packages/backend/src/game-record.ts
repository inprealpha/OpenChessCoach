// What a game's record says about its players: their ratings, the site and the rating pool, and
// whether the owner of the app is one of them (#33). A game the owner didn't play is told about as
// White's or Black's game, never as "you".
import type { GameDetail, PlayerProfile, RatingSite } from '@chess-coach/shared/protocol';
import { sideOf } from '@chess-coach/shared/pgn';

/** What a game's record says about its players' ratings: each side's, the site and the rating pool. */
export interface GameRatings {
  white?: number;
  black?: number;
  site?: RatingSite;
  /** The site's name for the pool, as the Player Profile records it: "blitz" on Lichess, "chess_blitz" on chess.com. */
  pool?: string;
  /** It counted for no rating. A chess.com PGN that was pasted, or fetched before the import wrote it down, doesn't say so. */
  casual?: true;
}

/**
 * A PGN's headers, read without replaying its moves: its tag pairs up to the first move. The PGN is
 * one the import already parsed, so this only reads back what it stored.
 */
export function pgnHeaders(pgn: string): Record<string, string> {
  const out: Record<string, string> = {};
  const end = pgn.search(/^[ \t]*[^\s[]/m);
  const head = end < 0 ? pgn : pgn.slice(0, end);
  for (const m of head.matchAll(/\[(\w+)\s+"((?:\\.|[^"\\])*)"\s*\]/g)) out[m[1] as string] = (m[2] as string).replace(/\\(.)/g, '$1');
  return out;
}

function elo(value: string | undefined): number | undefined {
  // Lichess writes "?" for a player with no rating, and a few sites write 0.
  const n = value && /^\d{1,4}$/.test(value.trim()) ? Number(value) : 0;
  return n >= 100 && n <= 3500 ? n : undefined;
}

/** Where a game was played: its source, or for a pasted PGN, the site its headers name. */
function siteOf(game: Pick<GameDetail, 'source'>, headers: Record<string, string>): RatingSite | undefined {
  if (game.source === 'lichess' || game.source === 'chesscom') return game.source;
  const site = headers.Site?.toLowerCase() ?? '';
  if (site.includes('lichess.org')) return 'lichess';
  if (site.includes('chess.com')) return 'chesscom';
  return undefined;
}

const LICHESS_POOLS = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'];

/**
 * The rating pool of a game's time control, by each site's rule: the base time plus 40 times the
 * increment, in seconds. Lichess: under 30 ultra-bullet, 180 bullet, 480 blitz, 1500 rapid, then
 * classical; chess.com: under 180 bullet, 600 blitz, then rapid. Daily and correspondence games
 * have no clock per move ("-", or "1/86400" on chess.com).
 */
export function poolOf(site: RatingSite, timeControl: string | undefined): string | undefined {
  const tc = timeControl?.trim();
  if (!tc) return undefined;
  if (tc === '-' || tc.includes('/')) return site === 'lichess' ? 'correspondence' : 'chess_daily';
  const m = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return undefined;
  const total = Number(m[1]) + 40 * Number(m[2] ?? 0);
  if (site === 'lichess') return total < 30 ? 'ultraBullet' : total < 180 ? 'bullet' : total < 480 ? 'blitz' : total < 1500 ? 'rapid' : 'classical';
  return total < 180 ? 'chess_bullet' : total < 600 ? 'chess_blitz' : 'chess_rapid';
}

export const SPEEDS = ['bullet', 'blitz', 'rapid', 'classical', 'daily'] as const;
export type Speed = (typeof SPEEDS)[number];

/** How fast a game was, in the words both sites share; undefined where its record doesn't say. */
export function speedOf(game: Pick<GameDetail, 'source' | 'pgn'>): Speed | undefined {
  const pool = gameRatings(game).pool?.replace('chess_', '').toLowerCase();
  return pool === 'ultrabullet' ? 'bullet' : pool === 'correspondence' ? 'daily' : SPEEDS.find((s) => s === pool);
}

/** By source and PGN. A PGN never changes, and reading hundreds of them takes a while. */
const ratings = new Map<GameDetail['source'], Map<string, Readonly<GameRatings>>>();

/** Each player's rating as the game's record gives it, with its site and pool. */
export function gameRatings(game: Pick<GameDetail, 'source' | 'pgn'>): Readonly<GameRatings> {
  // An Engine Game's PGN is the app's own, and the Engine's strength is no rating.
  if (game.source === 'engine') return {};
  const from = ratings.get(game.source) ?? new Map<string, Readonly<GameRatings>>();
  ratings.set(game.source, from);
  const known = from.get(game.pgn) ?? readRatings(game);
  from.set(game.pgn, known);
  return known;
}

function readRatings(game: Pick<GameDetail, 'source' | 'pgn'>): GameRatings {
  const headers = pgnHeaders(game.pgn);
  const white = elo(headers.WhiteElo);
  const black = elo(headers.BlackElo);
  const site = siteOf(game, headers);
  // Lichess names the pool in its Event ("Rated Blitz game"); otherwise the time control says.
  const named = site === 'lichess' ? headers.Event?.match(/\b(ultraBullet|bullet|blitz|rapid|classical|correspondence)\b/i)?.[1] : undefined;
  const pool = named ? LICHESS_POOLS.find((p) => p.toLowerCase() === named.toLowerCase()) : site ? poolOf(site, headers.TimeControl) : undefined;
  return { ...(white ? { white } : {}), ...(black ? { black } : {}), ...(site ? { site } : {}), ...(pool ? { pool } : {}), ...(/^casual/i.test(headers.Event ?? '') ? { casual: true } : {}) };
}

/**
 * Whether the owner played this game. Only a game from the site the Player Profile's account is
 * on can tell: there, a game that names neither side by that username is someone else's, such as a
 * friend's games fetched by their username. Any other game is taken as the owner's, as before.
 */
export function ownersGame(profile: Pick<PlayerProfile, 'ratingSource'>, game: Pick<GameDetail, 'source' | 'white' | 'black'>): boolean {
  const account = profile.ratingSource;
  if (!account || (game.source !== 'lichess' && game.source !== 'chesscom') || game.source !== account.site) return true;
  return sideOf({ White: game.white, Black: game.black }, account.username) !== undefined;
}
