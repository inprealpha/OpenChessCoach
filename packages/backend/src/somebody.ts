// Somebody the Player knows, as an opponent: their first moves come from their public games, as often as they
// play them, and the rest from Maia-3 at their rating. What tells players of one level apart is how they open.
// On 21 players' later games this found 60 in 100 of their first four moves, and Maia-3 alone 33. From move 5 on
// nearly every position is new, and weighing Maia-3 by the moves they like added 1 to 4 in 100, so it isn't done.
import { INITIAL_FEN, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import type { Somebody } from '@chess-coach/shared/own-openings';
import type { RatingSite } from '@chess-coach/shared/protocol';
import { fetchGamesSince, fetchRating, type SiteGame } from '@chess-coach/shared/sites';
import { AppError } from './errors.ts';
import type { AppContext } from './handlers/index.ts';
import { stopLooking } from './imports/new-games.ts';
import { openingOf, repliesOf } from './own-openings.ts';
import { maiaRating } from './tempting-moves/rating.ts';

const DAY = 24 * 60 * 60_000;
/** Their last month, and the past year too when that is fewer games than `ENOUGH`. */
const STRETCHES = [30, 365];
const ENOUGH = 100;
/** Where Maia-3 stands for somebody whose rating doesn't convert, such as from daily games. */
const UNKNOWN_RATING = 1500;

type Asked = [app: AppContext, site: RatingSite, username: string, signal: AbortSignal, progress: (done: number, total: number) => void];
const reading = new WeakMap<AppContext, { done: Promise<unknown>; stop: AbortController }>();

/**
 * Reads somebody's public games and gives how they open. The games themselves are never saved. Whoever is asked for
 * last is who is wanted: a busy player's games take a minute, and a wrong name would hold up the right one for that long.
 */
export async function somebody(...[app, site, username, signal, progress]: Asked): Promise<Somebody> {
  const before = reading.get(app);
  before?.stop.abort();
  const stop = new AbortController();
  const found = Promise.resolve(before?.done).then(() => read(app, site, username, AbortSignal.any([signal, stop.signal]), progress));
  const mine = { stop, done: found.catch(() => undefined) };
  reading.set(app, mine);
  try {
    return await found;
  } finally {
    if (reading.get(app) === mine) reading.delete(app);
  }
}

async function read(...[app, site, username, signal, progress]: Asked): Promise<Somebody> {
  signal.throwIfAborted();
  // One request at a time for a site: what the Player waits for goes first, and the rest carries on later.
  await stopLooking(app);
  const { rating, pool, blitz } = await fetchRating(app.fetch, site, username, signal);
  const wanted = username.trim().toLowerCase();
  const lines: Record<Side, PlayedMove[][]> = { white: [], black: [] };
  let name = username.trim();
  let games = 0;
  const now = app.clock.now().getTime();
  const add = (batch: SiteGame[]) => {
    for (const { finished, game } of batch) {
      const side = (['white', 'black'] as const).find((s) => game.headers[s === 'white' ? 'White' : 'Black']?.toLowerCase() === wanted);
      if (!finished || !side || game.startFen !== INITIAL_FEN) continue;
      name = game.headers[side === 'white' ? 'White' : 'Black']!;
      lines[side].push(openingOf(game.moves));
      games++;
    }
    progress(games, 0);
  };
  let until = Infinity;
  for (const days of STRETCHES) {
    const since = now - days * DAY;
    if (games < ENOUGH) await fetchGamesSince({ fetch: app.fetch, signal, now: () => now, ...(until < Infinity ? { until } : {}) }, site, username, since, add);
    until = since;
  }
  if (!games) throw new AppError('not-found', `${name} has played no games there in the past year.`);
  return { name, rating: maiaRating({ rating, site, pool, blitz }) ?? UNKNOWN_RATING, games, plays: { white: repliesOf(lines.white, 'white'), black: repliesOf(lines.black, 'black') } };
}
