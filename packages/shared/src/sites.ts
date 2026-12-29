// Lichess and chess.com public APIs, by username. Only finished games are ever imported, so the
// app can never be used to look at a game that is still being played.
import { AppError } from './app-error.ts';
import { breathe, READ_AT_ONCE } from './breathe.ts';
import { headerDate, parseSinglePgn, type ParsedGame } from './pgn.ts';
import type { RatingSite } from './protocol.ts';
import { SITE_NAME } from './rating.ts';

export const LICHESS = 'https://lichess.org';
export const CHESSCOM = 'https://api.chess.com';
export const CHESSCOM_GAME = /^https?:\/\/(?:www\.)?chess\.com\/game\/((?:live|daily)\/\d+)(?:[/?#]|$)/i;
// Both sites ask API users to say who they are and how to reach them.
const USER_AGENT = 'OpenChessCoach (a personal chess learning app; one request at a time; https://github.com/inprealpha/OpenChessCoach)';
/** How long a site may go quiet, before answering or in the middle of an answer, before the app gives up. */
export const SITE_TIMEOUT_MS = 30_000;
/** The games handed over at a time: they are saved together, and the desktop answers nobody meanwhile. */
const BATCH = 100;
/**
 * chess.com hands out the same answer for up to half an hour, whoever asks, so a game finished since it
 * was made is missing. One younger than a minute is as good as new; one older has been checked again
 * and still holds. (Measured in December 2026 on 294 players; the `Age` header can say less than the truth.)
 */
const NEW_ANSWER_MS = 60_000;
export const KEPT_ANSWER_MS = 31 * 60_000;

export interface SiteGame {
  site: RatingSite;
  sourceId: string;
  game: ParsedGame;
  /** False for a game still being played; it must be fetched again once it is over. */
  finished: boolean;
  /** The time the site orders this game by, in ms: when it started on Lichess, when it ended on chess.com. */
  time: number;
}

/**
 * Hands over a batch of games as they arrive, with how many in that stretch couldn't be read.
 * Games that never became a game (aborted, never started) and variants aren't handed over.
 * `rechecked` lists the Lichess games asked for again by id in this batch: those not handed over
 * as still being played are no longer waited for.
 */
export type OnBatch = (games: SiteGame[], unreadable: number, rechecked: string[]) => void;

export interface SiteOptions {
  fetch: typeof fetch;
  /** Stops the import, for example when the Player's connection closes. */
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Only games before this time (ms, as the site orders games), for a stretch of the past. */
  until?: number;
  /** The time now, in ms; the device's own clock by default. */
  now?: () => number;
}

/** An error from the caller's own code while an answer streams in, passed on untouched. */
class CallerError extends Error {
  readonly inner: unknown;
  constructor(inner: unknown) {
    super('The caller failed while reading a site');
    this.inner = inner;
  }
}

/** Lichess wants one request at a time, so every Lichess call goes through this queue. */
let lichessQueue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const next = lichessQueue.then(fn, fn);
  lichessQueue = next.catch(() => undefined);
  return next;
}

/** Sites with an import by username running; one at a time per site, as each limits parallel requests. */
const importing = new Set<RatingSite>();

/** Whether games are being fetched from `site` right now. */
export function isImporting(site: RatingSite): boolean {
  return importing.has(site);
}

function cleanUsername(username: string): string {
  const u = username.trim();
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(u)) throw new AppError('bad-request', 'Usernames only use letters, numbers, - and _.');
  return u;
}

/**
 * Asks a site for `url` and reads the answer with `read`, which calls `alive` whenever more of the
 * answer arrives. Gives up when the site goes quiet for the timeout, and turns every failure into
 * an error written for the Player.
 */
async function request<T>(
  opts: SiteOptions,
  site: RatingSite,
  url: string,
  username: string,
  accept: string,
  read: (res: Response, alive: () => void) => Promise<T>,
  body?: string,
): Promise<T> {
  const name = SITE_NAME[site];
  const abort = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, opts.timeoutMs ?? SITE_TIMEOUT_MS);
  };
  const stop = () => abort.abort();
  if (opts.signal?.aborted) abort.abort();
  else opts.signal?.addEventListener('abort', stop, { once: true });
  alive();
  try {
    let res: Response;
    try {
      res = await opts.fetch(
        url,
        body === undefined
          ? { headers: { accept, 'user-agent': USER_AGENT }, signal: abort.signal }
          : { method: 'POST', body, headers: { accept, 'content-type': 'text/plain', 'user-agent': USER_AGENT }, signal: abort.signal },
      );
    } catch (err) {
      if (abort.signal.aborted) throw err;
      throw new AppError('site-unreachable', `Couldn't reach ${name}. Check the desktop's internet connection and try again.`);
    }
    if (res.status === 404) throw new AppError('unknown-user', `${name} has no player called "${username}". Check the spelling.`);
    if (res.status === 429) throw new AppError('rate-limited', `${name} is limiting requests right now. Wait a minute and try again.`);
    if (!res.ok) throw new AppError('site-unreachable', `${name} answered with an error (${res.status}). Try again later.`);
    return await read(res, alive);
  } catch (err) {
    if (err instanceof CallerError) throw err.inner;
    if (opts.signal?.aborted) throw new AppError('cancelled', 'The import was stopped.');
    if (timedOut) throw new AppError('site-unreachable', `${name} stopped answering. Try again later.`);
    if (err instanceof AppError) throw err;
    if (err instanceof SyntaxError) throw new AppError('site-unreachable', `${name} sent an answer the app couldn’t read. Try again later.`);
    throw new AppError('site-unreachable', `The connection to ${name} broke off. Try again.`);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', stop);
    // Closes an answer that wasn't read to the end, so no request outlives its turn.
    abort.abort();
  }
}

/** Reads an answer as text as it arrives, calling `alive` for every piece. */
async function readChunks(res: Response, alive: () => void, onText: (text: string) => void): Promise<void> {
  const reader = res.body?.getReader();
  if (!reader) {
    onText(await res.text());
    return;
  }
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    alive();
    onText(decoder.decode(value, { stream: !done }));
    if (done) return;
  }
}

async function readJson<T>(res: Response, alive: () => void): Promise<T> {
  let text = '';
  await readChunks(res, alive, (t) => (text += t));
  return JSON.parse(text) as T;
}

/** A Player's rating on a site, with the pool it is from and, for Maia-3, their blitz rating there. */
export interface SiteRating {
  rating: number;
  /** The site's name for the pool `rating` is from, such as "rapid" or "chess_daily". */
  pool: string;
  /** The Player's blitz rating on the site, when they have played blitz there. */
  blitz?: number;
}

/** The Player's rating on `site`; `signal` stops the lookup, for example when the Player's connection closes. */
export async function fetchRating(fetchImpl: typeof fetch, site: RatingSite, username: string, signal?: AbortSignal): Promise<SiteRating> {
  const u = cleanUsername(username);
  const opts: SiteOptions = { fetch: fetchImpl, ...(signal ? { signal } : {}) };
  // Neither site wants parallel requests, and an import can run for minutes.
  if (importing.has(site)) throw new AppError('rate-limited', `Games are being fetched from ${SITE_NAME[site]} right now. Try again once that’s done.`);
  if (site === 'lichess') {
    return oneAtATime(async () => {
      type User = { perfs?: Record<string, { rating?: number; games?: number }>; disabled?: boolean };
      const data = await request(opts, site, `${LICHESS}/api/user/${encodeURIComponent(u)}`, u, 'application/json', readJson<User>);
      if (data.disabled) throw new AppError('unknown-user', `The Lichess account "${u}" is closed.`);
      const perfs = data.perfs ?? {};
      const blitz = perfs.blitz?.rating && (perfs.blitz.games ?? 0) > 0 ? { blitz: perfs.blitz.rating } : {};
      for (const key of ['rapid', 'classical', 'blitz', 'bullet', 'correspondence']) {
        const p = perfs[key];
        if (p?.rating && (p.games ?? 0) > 0) return { rating: p.rating, pool: key, ...blitz };
      }
      return { rating: perfs.rapid?.rating ?? 1500, pool: 'rapid', ...blitz };
    });
  }
  type Stats = Record<string, { last?: { rating?: number } } | undefined>;
  const data = await request(opts, site, `${CHESSCOM}/pub/player/${encodeURIComponent(u.toLowerCase())}/stats`, u, 'application/json', readJson<Stats>);
  const blitz = data.chess_blitz?.last?.rating ? { blitz: data.chess_blitz.last.rating } : {};
  for (const key of ['chess_rapid', 'chess_daily', 'chess_blitz', 'chess_bullet']) {
    const r = data[key]?.last?.rating;
    if (r) return { rating: r, pool: key, ...blitz };
  }
  throw new AppError('unknown-user', `"${u}" has no rated games on chess.com yet.`);
}

/**
 * Every game a username played since `since` (ms; 0 for their whole history), oldest first,
 * handed to `onBatch` as it arrives so a long history is saved as it goes. On Lichess, the games
 * in `playing` (still being played at the last import) are then asked for again by id.
 * Gives the time since when a finished game can still be missing, where the site only had an old answer.
 */
export async function fetchGamesSince(
  opts: SiteOptions,
  site: RatingSite,
  username: string,
  since: number,
  onBatch: OnBatch,
  playing: readonly string[] = [],
): Promise<number | undefined> {
  const u = cleanUsername(username);
  // Per site, not per username: the site limits this desktop's requests, whoever they are for.
  if (importing.has(site)) throw new AppError('rate-limited', `Games are already being fetched from ${SITE_NAME[site]}. Wait for that to finish.`);
  importing.add(site);
  try {
    return await (site === 'lichess' ? lichessGames(opts, u, since, playing, onBatch) : chesscomGames(opts, u, since, onBatch));
  } finally {
    importing.delete(site);
  }
}

function parseOne(pgn: string | undefined): ParsedGame | undefined {
  if (!pgn) return undefined;
  try {
    return parseSinglePgn(pgn);
  } catch {
    return undefined;
  }
}

/** Lichess statuses of a game still being played. */
const LICHESS_PLAYING = new Set(['created', 'started']);
/** Lichess statuses of a game that never became one: it was aborted or never started. */
const LICHESS_VOID = new Set(['aborted', 'noStart', 'unknownFinish']);
/** Lichess hands over at most this many games per request by id. */
const LICHESS_IDS_MAX = 300;

async function lichessGames(opts: SiteOptions, username: string, since: number, playing: readonly string[], onBatch: OnBatch): Promise<undefined> {
  const shape = { pgnInJson: 'true', opening: 'true', clocks: 'true', evals: 'false' };
  const params = new URLSearchParams({
    // Games still being played come too: Lichess picks games by when they started, so the import
    // moves past them and asks for each again by id next time.
    ongoing: 'true',
    finished: 'true',
    sort: 'dateAsc',
    ...shape,
    perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence',
  });
  if (since > 0) params.set('since', String(since));
  if (opts.until !== undefined) params.set('until', String(opts.until));
  const url = `${LICHESS}/api/games/user/${encodeURIComponent(username)}?${params}`;
  const handed = new Set<string>();
  /** Reads an export answer, one game per line, handing over a batch every BATCH games (a recheck all at once). */
  const readExport = (rechecked: string[]) => async (res: Response, alive: () => void) => {
    let batch: SiteGame[] = [];
    let unreadable = 0;
    const hand = () => {
      try {
        onBatch(batch, unreadable, rechecked);
      } catch (err) {
        throw new CallerError(err);
      }
      batch = [];
      unreadable = 0;
    };
    const line = (text: string) => {
      if (!text.trim()) return;
      const g = JSON.parse(text) as { id: string; status?: string; variant?: string; pgn?: string; createdAt?: number };
      if ((g.variant && g.variant !== 'standard') || LICHESS_VOID.has(g.status ?? '')) return;
      const parsed = parseOne(g.pgn);
      const ongoing = LICHESS_PLAYING.has(g.status ?? 'started');
      // A game Lichess calls over must have moves that end in a result.
      if (!parsed || (!ongoing && !parsed.finished)) {
        unreadable++;
        return;
      }
      // Lichess writes "Time forfeit" for a player who left the game too, whose clock never ran out.
      if (g.status === 'timeout') parsed.headers.Termination = 'Abandoned';
      const time = g.createdAt ?? Date.parse(headerDate(parsed.headers) ?? '');
      handed.add(g.id);
      batch.push({ site: 'lichess', sourceId: g.id, game: parsed, finished: !ongoing, time: Number.isFinite(time) ? time : 0 });
      // A recheck is handed over in one batch, so what it settles is saved together.
      if (!rechecked.length && batch.length >= BATCH) hand();
    };
    // The export streams one game per line; a long history takes minutes, so read it as it comes.
    let rest = '';
    await readChunks(res, alive, (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop() ?? '';
      for (const l of lines) line(l);
    });
    line(rest);
    if (batch.length || unreadable || rechecked.length) hand();
  };
  await oneAtATime(async () => {
    await request(opts, 'lichess', url, username, 'application/x-ndjson', readExport([]));
    // Games that were still being played last time and didn't come again: asked for by id.
    const recheck = playing.filter((id) => !handed.has(id));
    const idParams = new URLSearchParams(shape);
    for (let i = 0; i < recheck.length; i += LICHESS_IDS_MAX) {
      const ids = recheck.slice(i, i + LICHESS_IDS_MAX);
      await request(opts, 'lichess', `${LICHESS}/api/games/export/_ids?${idParams}`, username, 'application/x-ndjson', readExport(ids), ids.join(','));
    }
  });
}

/** A monthly archive's address ends in /YYYY/MM; '' for anything else. */
function archiveMonth(url: string): string {
  return url.match(/\/(\d{4})\/(\d{2})$/)?.slice(1, 3).join('/') ?? '';
}

/** When chess.com made this answer, if that is so long ago that a game can be missing and not so long that it was checked again. */
function madeBefore(res: Response, now: number): number | undefined {
  // "Tuesday, 29-Dec-2026 10:55:47 GMT+0000", which not every browser reads as it is.
  const [, day, month, year, time] = /(\d+)[- ](\w+)[- ](\d{4}) ([\d:]+)/.exec(res.headers.get('last-modified') ?? '') ?? [];
  const made = Date.parse(`${day} ${month} ${year} ${time} GMT`);
  return now - made > NEW_ANSWER_MS && now - made < KEPT_ANSWER_MS ? made : undefined;
}

/** The finished games of a month's PGN file that aren't in `known`, by id, oldest first. It doesn't say which were unrated. */
function gamesInFile(file: string, known: ReadonlySet<string>): SiteGame[] {
  const found: SiteGame[] = [];
  for (const pgn of file.split(/\r?\n\r?\n(?=\[Event )/)) {
    const id = /^\[Link ".*\/([\w-]+)"\]/m.exec(pgn)?.[1];
    if (!id || known.has(id)) continue;
    const game = parseOne(pgn);
    // Only the answer itself names every variant: a game from a set position can be one, and waits for it.
    if (!game?.finished || game.headers.Variant || game.headers.FEN) continue;
    const time = Date.parse(`${game.headers.EndDate?.replaceAll('.', '-')}T${game.headers.EndTime}Z`);
    if (time) found.push({ site: 'chesscom', sourceId: id, game, finished: true, time });
  }
  return found.sort((a, b) => a.time - b.time);
}

async function chesscomGames(opts: SiteOptions, username: string, since: number, onBatch: OnBatch): Promise<number | undefined> {
  const base = `${CHESSCOM}/pub/player/${encodeURIComponent(username.toLowerCase())}`;
  const { archives = [] } = await request(opts, 'chesscom', `${base}/games/archives`, username, 'application/json', readJson<{ archives?: string[] }>);
  const all = archives.filter((a) => a.startsWith(`${CHESSCOM}/`) && archiveMonth(a)).sort((a, b) => archiveMonth(a).localeCompare(archiveMonth(b)));
  const newest = all.at(-1);
  // chess.com files each game under the month it ended, so the month of `since` still has to be read.
  const monthOf = (time: number) => new Date(time).toISOString().slice(0, 7).replace('-', '/');
  const from = since > 0 ? monthOf(since) : '';
  const to = opts.until === undefined ? '9999/12' : monthOf(opts.until);
  const now = opts.now ?? Date.now;
  // One month at a time: chess.com limits parallel requests, not requests in a row.
  for (const archive of all.filter((a) => archiveMonth(a) >= from && archiveMonth(a) <= to)) {
    type Month = { games?: { url: string; uuid?: string; pgn?: string; rules?: string; rated?: boolean; end_time?: number }[] };
    let made: number | undefined;
    const { games = [] } = await request(opts, 'chesscom', archive, username, 'application/json', (res, alive) => {
      made = madeBefore(res, now());
      return readJson<Month>(res, alive);
    });
    const [year, month] = archiveMonth(archive).split('/').map(Number) as [number, number];
    // A game with no end time isn't over; it counts as played when its month began. Only the
    // newest month can hold one: anywhere else it is a game that never finished and never will.
    const timeOf = (g: { end_time?: number }) => (g.end_time ? g.end_time * 1000 : Date.UTC(year, month - 1, 1));
    let batch: SiteGame[] = [];
    let unreadable = 0;
    const hand = () => {
      onBatch(batch, unreadable, []);
      batch = [];
      unreadable = 0;
    };
    for (const [i, g] of [...games].sort((a, b) => timeOf(a) - timeOf(b)).entries()) {
      // A month of bullet can be a thousand games: seconds in which the desktop would answer nobody.
      if (i % READ_AT_ONCE === 0) await breathe();
      if (opts.signal?.aborted) throw new AppError('cancelled', 'The import was stopped.');
      if (g.rules && g.rules !== 'chess') continue;
      if (!g.end_time && archive !== newest) continue;
      const time = timeOf(g);
      const finished = Boolean(g.end_time);
      // A game still being played is always handed over, so it is counted as skipped.
      if (finished && (time < since || time >= (opts.until ?? Infinity))) continue;
      const parsed = parseOne(g.pgn);
      // A game that ended must have moves that end in a result.
      if (!parsed || (finished && !parsed.finished)) {
        unreadable++;
        continue;
      }
      // chess.com can send either its UUID or URL as the identifier. Keep the public
      // game link in the saved PGN so a later paste or fetch can use either form.
      if (CHESSCOM_GAME.test(g.url)) parsed.headers.Link = g.url;
      // A chess.com PGN says "Live Chess" for rated and unrated games alike. Lichess calls the unrated ones casual.
      if (g.rated === false) parsed.headers.Event = 'Casual game';
      batch.push({ site: 'chesscom', sourceId: g.uuid ?? g.url, game: parsed, finished, time });
      if (batch.length >= BATCH) hand();
    }
    if (batch.length || unreadable) hand();
    if (archive !== newest || made === undefined) continue;
    // The same month as a PGN file is an answer of its own, mostly a newer one.
    let file = '';
    await request(opts, 'chesscom', `${archive}/pgn`, username, '*/*', (res, alive) => {
      made = madeBefore(res, now());
      return readChunks(res, alive, (text) => (file += text));
    });
    batch = gamesInFile(file, new Set(games.map((g) => g.uuid ?? g.url))).filter((g) => g.time >= since && g.time < (opts.until ?? Infinity));
    if (batch.length) hand();
    return made;
  }
  return undefined;
}
