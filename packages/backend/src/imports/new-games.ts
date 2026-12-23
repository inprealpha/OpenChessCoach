// New games arrive by themselves: when a device opens the app, the desktop asks the Player's linked
// site for the games finished since it last asked. Nothing here is ever an error to the Player: a
// site that fails or limits requests is left alone for longer each time, and asked again later.
import type { NewGames, PlayerProfile } from '@chess-coach/shared/protocol';
import { MIN_REACH } from '@chess-coach/shared/second-chance';
import { all, getMeta, one, setMeta } from '../db.ts';
import { AppError } from '../errors.ts';
import { getGame, importedThrough, setImportedThrough } from '../games.ts';
import type { AppContext } from '../handlers/index.ts';
import { getProfile, updateProfile } from '../profile.ts';
import { importGames, type ImportCounts } from './import-games.ts';
import { fetchRating, isImporting } from './sites.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How far back the first look goes. The whole history comes only when the Player fetches it. */
const FIRST_LOOK = 30 * DAY;
/** The least time between two looks, however many devices are open. */
const LOOK_EVERY = 30_000;
/** After a failure: a minute (the desktop may just have woken up), then twice as long each time. */
const RETRY_AFTER = MINUTE;
/** A site that limits requests, or doesn't know the username, gets a longer rest from the start. */
const REFUSED_RETRY_AFTER = 5 * MINUTE;
const RETRY_MAX = 12 * 60 * MINUTE;
/** A game counts as new for this long, unless it gets a Review first. */
const NEW_FOR = DAY;
/** How many of the new games are sent; the rest are in the game list. */
const NEW_SHOWN = 3;

type Account = NonNullable<PlayerProfile['ratingSource']>;

/** What the desktop remembers about looking at one account, also across a restart. */
interface Look {
  /**
   * Every game since the first look is imported up to this time (ms, as the site orders games).
   * Kept apart from an import by username, which must still fetch everything before the first look.
   */
  through: number;
  /** When the site may be asked again. */
  askAgain: number;
  failures: number;
}

const lookKey = ({ site, username }: Account): string => `look:${site}:${username.trim().toLowerCase()}`;

function savedLook(app: AppContext, account: Account): Look {
  const saved = getMeta(app.db, lookKey(account));
  return saved ? (JSON.parse(saved) as Look) : { through: 0, askAgain: 0, failures: 0 };
}

const running = new WeakMap<AppContext, { done: Promise<number>; stop: AbortController }>();

/**
 * Asks the linked site for new games, and gives how many came. Devices that ask at the same time
 * share one look, which goes on when they leave: a phone that locks still finds the games later.
 */
export async function lookForNewGames(app: AppContext): Promise<number> {
  const already = running.get(app);
  if (already) return already.done;
  const account = getProfile(app.db).ratingSource;
  if (!account || app.stopping.aborted || isImporting(account.site)) return 0;
  const now = app.clock.now().getTime();
  const { askAgain } = savedLook(app, account);
  // A time further off than any wait was saved under a clock that has since been put right.
  if (now < askAgain && askAgain <= now + RETRY_MAX) return 0;
  const stop = new AbortController();
  const done = look(app, account, stop.signal).finally(() => running.delete(app));
  running.set(app, { done, stop });
  return done;
}

/** Stops a look that is going on. The games it already brought in stay. */
export async function stopLooking(app: AppContext): Promise<void> {
  const now = running.get(app);
  now?.stop.abort();
  await now?.done;
}

async function look(app: AppContext, account: Account, stopped: AbortSignal): Promise<number> {
  const { db, clock } = app;
  const { site, username } = account;
  const before = savedLook(app, account);
  const whole = importedThrough(db, site, username);
  // Once an import by username has got as far as the looks, the two are one history again.
  const joined = whole > 0 && whole >= before.through;
  const since = joined ? whole : before.through || clock.now().getTime() - FIRST_LOOK;
  let through = since;
  const save = (state: Partial<Look>) => setMeta(db, lookKey(account), JSON.stringify({ ...before, through, ...state }));
  const counts: ImportCounts = { imported: 0, duplicates: 0, skippedUnfinished: 0, unreadable: 0 };
  try {
    await importGames(app, {
      site, username, since, counts,
      signal: AbortSignal.any([app.stopping, stopped]),
      saved: (reached, ids) => {
        through = reached;
        if (joined) setImportedThrough(db, site, username, reached);
        save({});
        addNew(app, ids);
      },
    });
    await lateRating(app, account, AbortSignal.any([app.stopping, stopped]));
    save({ askAgain: clock.now().getTime() + LOOK_EVERY, failures: 0 });
  } catch (err) {
    const code = err instanceof AppError ? err.code : undefined;
    // Stopped for something the Player asked for: no fault of the site's.
    if (app.stopping.aborted || code === 'cancelled') return counts.imported;
    const failures = before.failures + 1;
    const first = code === 'rate-limited' || code === 'unknown-user' ? REFUSED_RETRY_AFTER : RETRY_AFTER;
    save({ askAgain: clock.now().getTime() + Math.min(RETRY_MAX, first * 2 ** (failures - 1)), failures });
    app.log(`New games from ${site}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return counts.imported;
}

/** The rating of an account that was linked while its site couldn't be asked. */
async function lateRating(app: AppContext, account: Account, signal: AbortSignal): Promise<void> {
  if (getProfile(app.db).rating !== null) return;
  const found = await fetchRating(app.fetch, account.site, account.username, signal);
  updateProfile(app.db, { rating: { ...account, ...found } });
}

const NEW_KEY = 'newGames';
interface Arrival {
  id: number;
  at: number;
}

function arrivals(app: AppContext): Arrival[] {
  const after = app.clock.now().getTime() - NEW_FOR;
  return (JSON.parse(getMeta(app.db, NEW_KEY) ?? '[]') as Arrival[]).filter((a) => a.at > after);
}

function addNew(app: AppContext, ids: number[]): void {
  const at = app.clock.now().getTime();
  if (ids.length) setMeta(app.db, NEW_KEY, JSON.stringify([...arrivals(app), ...ids.map((id) => ({ id, at }))]));
}

/** The games that arrived by themselves and that the Player hasn't got to yet, newest first. */
export function newGames(app: AppContext): NewGames {
  const { db } = app;
  const ids = all<{ id: number }>(db, `SELECT id FROM games WHERE id IN (SELECT value FROM json_each(?))
      AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.game_id = games.id) ORDER BY played_at DESC, id DESC`,
    JSON.stringify(arrivals(app).map((a) => a.id))).map((g) => g.id);
  return { count: ids.length, games: ids.slice(0, NEW_SHOWN).map((id) => ({ ...summary(app, id), moments: moments(app, id) })) };
}

function summary(app: AppContext, id: number) {
  const { pgn: _pgn, moves: _moves, startFen: _startFen, ...game } = getGame(app.db, id);
  return game;
}

/** Positions in a game still to try again (ADR 0016), or null while it hasn't been looked through. */
function moments({ db }: AppContext, id: number): number | null {
  if (!one(db, 'SELECT 1 FROM game_scans WHERE game_id = ?', id)) return null;
  return one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM second_chances WHERE game_id = ? AND COALESCE(reach, 1) >= ?
    AND position NOT IN (SELECT position FROM chance_tries)`, id, MIN_REACH)!.n;
}
