// New games arrive by themselves: when a device opens the app, the desktop asks the Player's linked
// site for the games finished since it last asked. Nothing here is ever an error to the Player: a
// site that fails or limits requests is left alone for longer each time, and asked again later.
import { outcomeOf, playLine } from '@chess-coach/shared/chess';
import { SHORT_GAME } from '@chess-coach/shared/key-moments';
import type { NewGames, PlayerProfile, Resigned } from '@chess-coach/shared/protocol';
import { RATING_DAYS } from '@chess-coach/shared/rating';
import { gaveUpUnbeaten, resignedOrMated } from '@chess-coach/shared/resigning';
import { all, getMeta, one, setMeta } from '../db.ts';
import { AppError, savingProblem } from '../errors.ts';
import { countGames, getGame, importedThrough, setImportedThrough } from '../games.ts';
import type { AppContext } from '../handlers/index.ts';
import { getProfile, updateProfile } from '../profile.ts';
import { followRating } from '../rating.ts';
import { knowsCostliest, leftToTry, nextChance, stoodAtEnd } from '../second-chances.ts';
import { importGames, type ImportCounts } from './import-games.ts';
import { fetchRating, isImporting, KEPT_ANSWER_MS } from '@chess-coach/shared/sites';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/**
 * How far back the first look goes. The rest of the year comes at once for a Player with few games
 * (`FEW_GAMES`), for others once they look at their rating (`fetchPastYear`), and the whole history
 * only when they fetch it.
 */
const FIRST_LOOK = 30 * DAY;
/** Fewer than this give about a week of Second chances: somebody who hardly played this month still has mistakes of their own. */
const FEW_GAMES = 10;
/** The least time between two looks, however many devices are open. */
const LOOK_EVERY = 30_000;
/** After a failure: a minute (the desktop may just have woken up), then twice as long each time. */
const RETRY_AFTER = MINUTE;
/** A site that limits requests, or doesn't know the username, gets a longer rest from the start. */
const REFUSED_RETRY_AFTER = 5 * MINUTE;
const RETRY_MAX = 12 * 60 * MINUTE;
/** A game counts as new for this long, unless it gets a Review first. */
const NEW_FOR = DAY;
/** From the start of a lost game to the start of the newest: one evening. */
const SAME_EVENING = 3 * 60 * MINUTE;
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
  /** The stretch of the past year still to fetch; empty once `from` has reached `until`. */
  past?: { from: number; until: number };
  /** The Player was in a game against the clock at the last look. Only Lichess says so. */
  playing?: boolean;
  /** The last look brought nothing, and the site's answer was from this time: a game finished since can be missing. */
  missingSince?: number;
}

const lookKey = ({ site, username }: Account): string => `look:${site}:${username.trim().toLowerCase()}`;

function savedLook(app: AppContext, account: Account): Look {
  const saved = getMeta(app.db, lookKey(account));
  return saved ? (JSON.parse(saved) as Look) : { through: 0, askAgain: 0, failures: 0 };
}

/** Up to when every game of the linked account is imported, for a device that has to look by itself; nothing before the first look. */
export function gamesThrough(app: AppContext): { through?: number } {
  const account = getProfile(app.db).ratingSource;
  const through = account ? Math.max(savedLook(app, account).through, importedThrough(app.db, account.site, account.username)) : 0;
  return through ? { through } : {};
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

/** Stops a look that is going on, at new games or at the past year. The games it already brought in stay. */
export async function stopLooking(app: AppContext): Promise<void> {
  const now = [running.get(app), past.get(app)];
  for (const run of now) run?.stop.abort();
  await Promise.all(now.map((run) => run?.done));
}

const past = new WeakMap<AppContext, { done: Promise<unknown>; stop: AbortController }>();

/**
 * Brings in the linked account's games of the past year, which a rating is judged over,
 * and says whether that is still going on. Once they are in, or while the site is left alone, it asks
 * nothing. A run that breaks off carries on from there the next time.
 */
export function fetchPastYear(app: AppContext): boolean {
  if (past.has(app)) return true;
  const account = getProfile(app.db).ratingSource;
  if (!account || app.stopping.aborted) return false;
  // The first look comes first: it says where the past ends. Its games are the ones a Player waits for.
  const first = running.get(app)?.done;
  if (!first && !stretch(app, account)) return false;
  const stop = new AbortController();
  const done = Promise.resolve(first).then(() => pastYear(app, account, stop.signal)).catch((err: unknown) => {
    // Nobody waits for it, so what couldn't be saved, as on a full disk, is only said here. It is fetched another time.
    if (!app.stopping.aborted) app.log(`Games of the past year: ${savingProblem(err) ?? String(err)}`);
  }).finally(() => {
    past.delete(app);
    if (!app.stopping.aborted) app.broadcast({ kind: 'player-picture' });
  });
  past.set(app, { done, stop });
  return true;
}

/** The stretch of the past year that isn't in yet; undefined when there is none, or the site is to be left alone. */
function stretch(app: AppContext, account: Account): Look['past'] {
  const look = savedLook(app, account);
  const now = app.clock.now().getTime();
  if (!look.through || (look.failures && now < look.askAgain) || isImporting(account.site)) return undefined;
  // An account linked before the past year was fetched has every game since its first look.
  const { from, until } = look.past ?? { from: now - RATING_DAYS * DAY, until: look.through };
  // What an import by username brought in is in already.
  const left = { from: Math.max(from, importedThrough(app.db, account.site, account.username)), until };
  return left.from < left.until ? left : undefined;
}

/** Fetches what is missing of the past year, and gives how many games came. */
async function pastYear(app: AppContext, account: Account, stopped: AbortSignal): Promise<number> {
  const counts: ImportCounts = { imported: 0, duplicates: 0, skippedUnfinished: 0, unreadable: 0 };
  const left = stretch(app, account);
  if (!left || stopped.aborted || app.stopping.aborted) return 0;
  const save = (state: Partial<Look>) => setMeta(app.db, lookKey(account), JSON.stringify({ ...savedLook(app, account), ...state }));
  try {
    await importGames(app, {
      ...account, since: left.from, until: left.until, counts,
      signal: AbortSignal.any([app.stopping, stopped]),
      saved: (reached) => {
        save({ past: { ...left, from: Math.min(reached, left.until) } });
        app.broadcast({ kind: 'player-picture' });
      },
    });
    save({ past: { from: left.until, until: left.until }, failures: 0 });
  } catch (err) {
    if (!app.stopping.aborted && !(err instanceof AppError && err.code === 'cancelled')) leaveAlone(app, account, err);
  }
  return counts.imported;
}

/** After a failure the site is asked again later, and later still each time. */
function leaveAlone(app: AppContext, account: Account, err: unknown): void {
  const code = err instanceof AppError ? err.code : undefined;
  const look = savedLook(app, account);
  const failures = look.failures + 1;
  const first = code === 'rate-limited' || code === 'unknown-user' ? REFUSED_RETRY_AFTER : RETRY_AFTER;
  setMeta(app.db, lookKey(account), JSON.stringify({ ...look, askAgain: app.clock.now().getTime() + Math.min(RETRY_MAX, first * 2 ** (failures - 1)), failures }));
  app.log(`Games from ${account.site}: ${err instanceof Error ? err.message : String(err)}`);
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
  const past = before.past ?? (before.through ? undefined : { from: clock.now().getTime() - RATING_DAYS * DAY, until: since });
  const save = (state: Partial<Look>) => setMeta(db, lookKey(account), JSON.stringify({ ...before, through, ...(past ? { past } : {}), ...state }));
  const counts: ImportCounts = { imported: 0, duplicates: 0, skippedUnfinished: 0, unreadable: 0 };
  let playing = false;
  try {
    const missingSince = await importGames(app, {
      site, username, since, counts,
      playing: () => void (playing = true),
      signal: AbortSignal.any([app.stopping, stopped]),
      saved: (reached, ids) => {
        through = reached;
        if (joined) setImportedThrough(db, site, username, reached);
        save({});
        addNew(app, ids);
      },
    });
    // The first look comes right after linking, when the site has just been asked for the rating itself.
    if (counts.imported && before.through) followRating(db);
    await lateRating(app, account, AbortSignal.any([app.stopping, stopped]));
    save({ askAgain: clock.now().getTime() + LOOK_EVERY, failures: 0, playing, missingSince: counts.imported ? undefined : missingSince });
    if (countGames(db) < FEW_GAMES) return counts.imported + (await pastYear(app, account, stopped));
  } catch (err) {
    const code = err instanceof AppError ? err.code : undefined;
    // Stopped for something the Player asked for: no fault of the site's.
    if (app.stopping.aborted || code === 'cancelled') return counts.imported;
    save({});
    leaveAlone(app, account, err);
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

interface Arrived {
  id: number;
  reviewed: number;
  played: string;
}

/** The games that arrived by themselves and that the Player hasn't got to yet, newest first. */
export function newGames(app: AppContext): NewGames {
  const { db } = app;
  const arrived = all<Arrived>(db, `SELECT id, played_at AS played, EXISTS (SELECT 1 FROM reviews r WHERE r.game_id = games.id) AS reviewed
      FROM games WHERE id IN (SELECT value FROM json_each(?)) ORDER BY played_at DESC, id DESC`,
    JSON.stringify(arrivals(app).map((a) => a.id)));
  const ids = arrived.filter((g) => !g.reviewed).map((g) => g.id);
  const account = getProfile(db).ratingSource;
  const won = arrived[0] && !arrived[0].reviewed ? win(app, arrived[0].id) : undefined;
  // Asked for also when the win leads: it has the desktop look through the loss meanwhile, which is next.
  const lost = newestLoss(app, arrived);
  const { missingSince, playing } = account ? savedLook(app, account) : {};
  const late = missingSince !== undefined && app.clock.now().getTime() - missingSince < KEPT_ANSWER_MS;
  return { ...(late ? { late } : {}), ...(playing ? { playing } : {}), count: ids.length, lost: won ? null : lost, ...(won ? { won } : {}), games: ids.slice(0, NEW_SHOWN).map((id) => ({ ...summary(app, id), moments: moments(app, id) })) };
}

/**
 * The newest of these games that the Player lost and hasn't begun to try again, which is what they open the app for: it is
 * looked through before everything else. One in which no move of theirs is worth another try makes room for the loss before it.
 * One they have tried or reviewed doesn't: they are done with their loss, and what comes back today is next.
 * A draw later that evening doesn't take its place, and a win only until its Review is made (`win`).
 */
function newestLoss(app: AppContext, arrived: readonly Arrived[]): NewGames['lost'] {
  for (const { id, reviewed, played } of arrived) {
    if (Date.parse(arrived[0]!.played) - Date.parse(played) > SAME_EVENING) return null;
    const { result, playerSide, opponent } = summary(app, id);
    if (result !== (playerSide === 'white' ? '0-1' : '1-0')) continue;
    if (reviewed) return null;
    const { chance, scan, today } = nextChance(app, { gameId: id });
    if (today.tried) return null;
    const resigned = resignedUnbeaten(app, id);
    if (resigned) return { id, opponent, chance: null, resigned };
    if (chance || scan.running) return { id, opponent, chance: knowsCostliest(app, id) ? chance : null };
  }
  return null;
}

/** Fewer moves than this by both sides together, and no mate: the opponent only left. */
const A_GAME = 10;

/**
 * The game with its last position, when the Player won it: half of all evenings end so. The main menu leads with it, also after
 * a loss that evening. Simulated players said they come for the loss, but real ones look at the win: in 15,800 sittings on
 * Lichess that had both and ended with a win, 35 in 100 of the wins were looked at and 25 of the losses.
 */
function win(app: AppContext, id: number): NewGames['won'] {
  const { opponent, playerSide, result, startFen, moves } = getGame(app.db, id);
  if (result !== (playerSide === 'white' ? '1-0' : '0-1')) return undefined;
  const fen = playLine(startFen, moves).at(-1)?.fenAfter;
  return fen && (moves.length >= A_GAME || outcomeOf(fen)) ? { id, opponent, playerSide, fen } : undefined;
}

function resignedUnbeaten(app: AppContext, id: number): Resigned | undefined {
  const game = getGame(app.db, id);
  const { moves, startFen, playerSide } = game;
  // Somebody who leaves after a few moves had to go: there is nothing to say about how they stood.
  if (!resignedOrMated(game) || moves.length < 2 * SHORT_GAME) return undefined;
  const score = stoodAtEnd(app, id);
  const stood = score === undefined ? undefined : gaveUpUnbeaten(score);
  const end = playLine(startFen, moves).at(-1)!.fenAfter;
  return stood && !one(app.db, "SELECT 1 FROM games WHERE source = 'engine' AND start_fen = ?", end) ? { moves, startFen, playerSide, stood } : undefined;
}

function summary(app: AppContext, id: number) {
  const { pgn: _pgn, moves: _moves, startFen: _startFen, ...game } = getGame(app.db, id);
  return game;
}

/** Positions in a game still to try again, or null while it hasn't been looked through. */
function moments(app: AppContext, id: number): number | null {
  return one(app.db, 'SELECT 1 FROM game_scans WHERE game_id = ?', id) ? leftToTry(app, id) : null;
}
