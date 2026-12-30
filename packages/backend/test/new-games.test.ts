// Games from the linked account arrive by themselves: when the site is asked, what comes in, and
// that a site that fails is never the Player's problem.
import { ratingStories } from '../src/rating.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import type { RatingSite } from '@chess-coach/shared/protocol';
import { getMeta } from '../src/db.ts';
import { CHESSCOM, LICHESS } from '@chess-coach/shared/sites';
import { updateProfile } from '../src/profile.ts';
import { scanIdle } from '../src/second-chances.ts';
import type { VerifyInstance } from '../src/verify/instance.ts';
import { client, instance, rows } from './helpers.ts';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface Played {
  id: string;
  at: number;
  moves?: string;
  status?: string;
  lost?: boolean;
  /** Lichess writes the seconds on the clock, or a dash for a game that goes on for days. */
  clock?: string;
  /** The Player's rating before the game and how far the game moved it. */
  rated?: { event: string; before: number; moved: number };
}

/** A Lichess that answers as the real one does: games from `since` on, by when they started. */
function lichess(games: Played[]) {
  const asked: URL[] = [];
  const site = {
    asked,
    games,
    /** Answers with this status, or not at all, while set. */
    down: undefined as number | 'unreachable' | undefined,
    /** Holds every answer back until it resolves. */
    held: undefined as Promise<void> | undefined,
    fetch: (async (input, init) => {
      const url = new URL(String(input));
      asked.push(url);
      if (site.held) {
        const left = new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(new Error('aborted'))));
        left.catch(() => {});
        await Promise.race([site.held, left]);
      }
      if (site.down === 'unreachable') throw new TypeError('fetch failed');
      if (site.down) return new Response('', { status: site.down });
      if (url.pathname.startsWith('/api/user/')) return Response.json({ perfs: { rapid: { rating: 1500, games: 10 } } });
      const ids = url.pathname.endsWith('/_ids') ? String(init?.body).split(',') : undefined;
      const since = Number(url.searchParams.get('since') ?? 0);
      const until = Number(url.searchParams.get('until') ?? Infinity);
      const found = site.games.filter((g) => (ids ? ids.includes(g.id) : g.at >= since && g.at < until)).sort((a, b) => a.at - b.at);
      return new Response(found.map((g) => JSON.stringify(line(g))).join('\n'));
    }) as typeof fetch,
  };
  return site;
}

function line({ id, at, moves = '1. e4 e5 2. Nf3 Nc6', status = 'resign', rated, lost, clock = '600+0' }: Played) {
  const over = status !== 'started';
  const [date, time] = new Date(at).toISOString().split('T') as [string, string];
  const result = over ? (lost ? '0-1' : '1-0') : '*';
  const pgn = `[Site "${LICHESS}/${id}"]\n[White "Owner"]\n[Black "rival-${id}"]\n[Result "${result}"]\n[UTCDate "${date.replaceAll('-', '.')}"]\n[UTCTime "${time.slice(0, 8)}"]\n[TimeControl "${clock}"]\n${['timeout', 'outoftime'].includes(status) ? '[Termination "Time forfeit"]\n' : '[Termination "Normal"]\n'}${rated ? `[Event "Rated ${rated.event} game"]\n[WhiteElo "${rated.before}"]\n[WhiteRatingDiff "${rated.moved}"]\n` : ''}\n${moves} ${result}\n`;
  return { id, status, variant: 'standard', createdAt: at, pgn };
}

/** Links the account, for a Player who has games enough already, unless `games` says otherwise: with few, the past year comes in at once. */
function link(app: VerifyInstance, username = 'Owner', site: RatingSite = 'lichess', games = 10): void {
  for (let i = 0; i < games; i++) app.app.db.prepare("INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at) VALUES ('imported', 'pgn', ?, '', ?, '', 'Owner', 'rival', 'white', '1-0', '', '2020-01-01', '2020-01-01')").run(`old-${i}`, INITIAL_FEN);
  updateProfile(app.app.db, { rating: { site, username, rating: 1500, pool: 'rapid' } });
}

const fromSite = (app: VerifyInstance) => rows<{ source_id: string }>(app, "SELECT source_id FROM games WHERE source = 'lichess' ORDER BY played_at").map((g) => g.source_id);
const exports = (site: { asked: URL[] }) => site.asked.filter((u) => u.pathname.startsWith('/api/games/'));

it('the linked rating follows the newest games, without asking the site for it', async () => {
  const rated = (id: string, at: number, event: string, before: number, moved: number): Played => ({ id, at, rated: { event, before, moved } });
  const site = lichess([rated('first001', NOW - 3 * DAY, 'rapid', 1430, 5)]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  const rating = async () => (await c.request('profile.get', {})).rating;
  // Linking has just asked the site for the rating, so the first look leaves it alone.
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 1 });
  expect(await rating()).toBe(1500);

  site.games.push(rated('rapid001', NOW + MINUTE, 'rapid', 1500, 7), rated('blitz001', NOW + 2 * MINUTE, 'blitz', 1640, -6), { id: 'casual01', at: NOW + 3 * MINUTE });
  app.clock.advance(5 * MINUTE);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 3 });
  expect(await rating()).toBe(1507);
  expect(rows(app, 'SELECT pool, blitz FROM rating_pools')).toEqual([{ pool: 'rapid', blitz: 1634 }]);
  expect(site.asked.filter((u) => u.pathname.startsWith('/api/user/'))).toEqual([]);
});

it('says while the Player is in a game against the clock, and not for one that goes on for days', async () => {
  const site = lichess([{ id: 'first001', at: NOW - DAY }, { id: 'days0001', at: NOW - DAY + MINUTE, status: 'started', clock: '-' }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  const look = () => {
    app.clock.advance(5 * MINUTE);
    return c.request('games.new', { look: true });
  };
  expect((await look()).playing).toBeUndefined();
  site.games.push({ id: 'now00001', at: NOW + MINUTE, status: 'started' });
  expect((await look()).playing).toBe(true);
  expect((await look()).playing).toBe(true);
  site.games.at(-1)!.status = 'resign';
  expect((await look()).playing).toBeUndefined();
});

it('the linked rating goes over to rapid once the Player mostly plays that', async () => {
  const rapid = Array.from({ length: 40 }, (_, i): Played => ({ id: `rapid${String(i).padStart(3, '0')}`, at: NOW + (i + 1) * MINUTE, rated: { event: 'rapid', before: 1160, moved: 2 } }));
  const site = lichess([{ id: 'first001', at: NOW - 3 * DAY }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Owner', rating: 942, pool: 'blitz', blitz: 942 } });
  const c = await client(app);
  await c.request('games.new', { look: true });
  const linked = async () => [(await c.request('profile.get', {})).rating, rows<{ pool: string }>(app, 'SELECT pool FROM rating_pools')[0]!.pool];
  site.games.push(...rapid.slice(0, 20));
  app.clock.advance(60 * MINUTE);
  await c.request('games.new', { look: true });
  expect(await linked()).toEqual([942, 'blitz']);
  expect((await c.request('profile.get', {})).ratingSource).toEqual({ site: 'lichess', username: 'Owner', pool: 'blitz' });
  site.games.push(...rapid.slice(20));
  app.clock.advance(60 * MINUTE);
  await c.request('games.new', { look: true });
  expect(await linked()).toEqual([1162, 'rapid']);
});

it('brings in the last 30 days once, then only what was played since, each game once', async () => {
  const site = lichess([{ id: 'ancient1', at: NOW - 31 * DAY }, { id: 'recent01', at: NOW - 3 * DAY }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 1, count: 1, games: [{ opponent: 'rival-recent01', result: '1-0', moments: null }] });
  expect(site.asked[0]!.searchParams.get('since')).toBe(String(NOW - 30 * DAY));

  site.games.push({ id: 'justnow1', at: NOW + MINUTE });
  app.clock.advance(5 * MINUTE);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 1, count: 2, games: [{ opponent: 'rival-justnow1' }, { opponent: 'rival-recent01' }] });
  expect(site.asked[1]!.searchParams.get('since')).toBe(String(NOW - 3 * DAY));
  app.clock.advance(5 * MINUTE);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 0, count: 2 });
  expect(fromSite(app)).toEqual(['recent01', 'justnow1']);
});

it('brings in the past year at once for a Player who hardly played this month', async () => {
  const site = lichess([{ id: 'ancient1', at: NOW - 400 * DAY }, { id: 'inayear1', at: NOW - 300 * DAY }, { id: 'inayear2', at: NOW - 60 * DAY }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app, 'Owner', 'lichess', 0);
  const c = await client(app);
  // They came in by themselves, but none of them is news.
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 2, count: 0 });
  expect(fromSite(app)).toEqual(['inayear1', 'inayear2']);
  const asked = site.asked.length;
  app.clock.advance(5 * MINUTE);
  await c.request('games.new', { look: true });
  expect(site.asked).toHaveLength(asked + 1);
});

it('gets the past year at a later look when the site failed halfway', async () => {
  const site = lichess([{ id: 'inayear1', at: NOW - 300 * DAY }]);
  let broken = true;
  const app = await instance({ seed: 'empty', fetch: ((input, init) => broken && String(input).includes('until=') ? Promise.resolve(new Response('', { status: 500 })) : site.fetch(input, init)) as typeof fetch });
  link(app, 'Owner', 'lichess', 0);
  const c = await client(app);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 0 });
  broken = false;
  app.clock.advance(5 * MINUTE);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 1 });
});

it('tells a player who left the game from one whose time ran out, which Lichess writes the same way', async () => {
  const site = lichess([{ id: 'ranout01', at: NOW - 2 * DAY, status: 'outoftime' }, { id: 'left0001', at: NOW - DAY, status: 'timeout' }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  expect(await (await client(app)).request('games.new', { look: true })).toMatchObject({ arrived: 2 });
  const pgns = rows<{ pgn: string }>(app, "SELECT pgn FROM games WHERE source = 'lichess' ORDER BY played_at").map((g) => g.pgn);
  expect(pgns[0]).toContain('[Termination "Time forfeit"]');
  expect(pgns[1]).toContain('[Termination "Abandoned"]');
});

it('still starts from the first look when that found nothing', async () => {
  const site = lichess([]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  await c.request('games.new', { look: true });
  app.clock.advance(45 * DAY);
  site.games.push({ id: 'between1', at: NOW + 5 * DAY });
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 1 });
});

it('asks no site without a linked account, nor when a device only wants to know what is new', async () => {
  const site = lichess([{ id: 'recent01', at: NOW - DAY }]);
  const app = await instance({ fetch: site.fetch });
  const c = await client(app);
  expect(await c.request('games.new', { look: true })).toEqual({ arrived: 0, count: 0, games: [], lost: null });
  link(app);
  expect(await c.request('games.new', {})).toEqual({ arrived: 0, count: 0, games: [], lost: null });
  expect(site.asked).toEqual([]);
});

it('shares one look between devices, and asks again only after half a minute', async () => {
  const site = lichess([{ id: 'recent01', at: NOW - DAY }]);
  let release = () => {};
  site.held = new Promise((r) => (release = r));
  const app = await instance({ fetch: site.fetch });
  link(app);
  const [desktop, phone] = [await client(app), await client(app)];
  const both = [desktop.request('games.new', { look: true }), phone.request('games.new', { look: true })];
  await expect.poll(() => site.asked.length).toBe(1);
  release();
  expect((await Promise.all(both)).map((r) => r.arrived)).toEqual([1, 1]);
  app.clock.advance(29_000);
  await phone.request('games.new', { look: true });
  expect(site.asked).toHaveLength(1);
  app.clock.advance(1_000);
  await phone.request('games.new', { look: true });
  expect(site.asked).toHaveLength(2);
});

it.each([
  { down: 'unreachable' as const, first: MINUTE },
  { down: 500, first: MINUTE },
  { down: 429, first: 5 * MINUTE },
  { down: 404, first: 5 * MINUTE },
])('a site that answers $down is silent, and asked less and less often until it works', async ({ down, first }) => {
  const site = lichess([{ id: 'recent01', at: NOW - DAY }]);
  site.down = down;
  const app = await instance({ fetch: site.fetch });
  link(app);
  const c = await client(app);
  const look = () => c.request('games.new', { look: true });
  let asked = 0;
  for (let failure = 0; failure < 12; failure++) {
    expect(await look()).toEqual({ arrived: 0, count: 0, games: [], lost: null });
    expect(site.asked).toHaveLength(++asked);
    const wait = Math.min(12 * 60 * MINUTE, first * 2 ** failure);
    app.clock.advance(wait - 1);
    await look();
    expect(site.asked).toHaveLength(asked);
    app.clock.advance(1);
  }
  // Back again: the next look works, and the waits start over.
  site.down = undefined;
  site.games.push({ id: 'newest01', at: app.clock.now().getTime() });
  expect(await look()).toMatchObject({ arrived: 2 });
  app.clock.advance(30_000);
  await look();
  expect(site.asked).toHaveLength(asked + 2);
});

it('remembers across a restart when the site may be asked again', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-new-games-'));
  onTestFinished(() => rmSync(dataDir, { recursive: true, force: true }));
  const site = lichess([]);
  site.down = 429;
  const first = await instance({ seed: 'empty', dataDir, fetch: site.fetch });
  link(first);
  await (await client(first)).request('games.new', { look: true });
  await first.stop();
  const again = await instance({ seed: 'empty', dataDir, fetch: site.fetch });
  await (await client(again)).request('games.new', { look: true });
  expect(site.asked).toHaveLength(1);
  // A clock put back by a year doesn't keep the site from being asked for a year.
  again.clock.advance(-365 * DAY);
  await (await client(again)).request('games.new', { look: true });
  expect(site.asked).toHaveLength(2);
});

it('leaves a game still being played alone, and brings it in once it is over', async () => {
  const site = lichess([{ id: 'going001', at: NOW - MINUTE, status: 'started' }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 0, count: 0 });
  site.games[0]!.status = 'mate';
  site.games.push({ id: 'later001', at: NOW + MINUTE });
  app.clock.advance(5 * MINUTE);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 2, count: 2 });
  expect(fromSite(app)).toEqual(['going001', 'later001']);
});

it('leaves the whole history to an import by username, which then carries both on from one point', async () => {
  const site = lichess([{ id: 'ancient1', at: NOW - 400 * DAY }, { id: 'recent01', at: NOW - DAY }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  await c.request('games.new', { look: true });
  expect(rows(app, 'SELECT * FROM site_imports')).toEqual([]);
  expect(await c.request('games.importUser', { site: 'lichess', username: 'owner' })).toMatchObject({ imported: 1, duplicates: 1 });
  expect(exports(site).at(-1)!.searchParams.has('since')).toBe(false);
  // Fetched by hand: the Player knows about those.
  expect(await c.request('games.new', {})).toMatchObject({ count: 1 });

  site.games.push({ id: 'later001', at: NOW + MINUTE });
  app.clock.advance(5 * MINUTE);
  await c.request('games.new', { look: true });
  expect(rows(app, 'SELECT imported_through FROM site_imports')).toEqual([{ imported_through: NOW + MINUTE }]);
  await c.request('games.importUser', { site: 'lichess', username: 'owner' });
  expect(exports(site).at(-1)!.searchParams.get('since')).toBe(String(NOW + MINUTE));
});

it('an import by username that broke off still fetches what it missed, whatever has arrived since', async () => {
  const site = lichess([{ id: 'ancient1', at: NOW - 400 * DAY }, { id: 'ancient2', at: NOW - 300 * DAY }, { id: 'recent01', at: NOW - DAY }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  await c.request('games.new', { look: true });
  app.app.db.prepare("INSERT INTO site_imports VALUES ('lichess', 'owner', ?)").run(NOW - 350 * DAY);
  app.clock.advance(5 * MINUTE);
  await c.request('games.new', { look: true });
  expect(rows(app, 'SELECT imported_through FROM site_imports')).toEqual([{ imported_through: NOW - 350 * DAY }]);
  expect(await c.request('games.importUser', { site: 'lichess', username: 'owner' })).toMatchObject({ imported: 1 });
  expect(fromSite(app)).toEqual(['ancient2', 'recent01']);
});

it('gives way when the Player fetches games or changes the account, which is no failure of the site', async () => {
  const site = lichess([{ id: 'recent01', at: NOW - DAY }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const [c, d] = [await client(app), await client(app)];
  for (const act of [
    () => d.request('games.importUser', { site: 'lichess', username: 'Owner' }),
    () => d.request('profile.update', { rating: { site: 'lichess', username: 'Owner2' } }),
  ]) {
    const before = site.asked.length;
    site.held = new Promise(() => {});
    const looking = c.request('games.new', { look: true });
    await expect.poll(() => site.asked.length).toBe(before + 1);
    site.held = undefined;
    await act();
    expect(await looking).toMatchObject({ arrived: 0 });
    expect(getMeta(app.app.db, 'look:lichess:owner')).toBeUndefined();
  }
});

it('a look goes on when the device that asked leaves, and its games are there when it comes back', async () => {
  const site = lichess([{ id: 'recent01', at: NOW - DAY }]);
  let release = () => {};
  site.held = new Promise((r) => (release = r));
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const phone = await client(app);
  const asking = phone.request('games.new', { look: true }).catch(() => undefined);
  await expect.poll(() => site.asked.length).toBe(1);
  await phone.close();
  await asking;
  release();
  await expect.poll(() => fromSite(app)).toEqual(['recent01']);
  expect(await (await client(app)).request('games.new', {})).toMatchObject({ count: 1 });
});

it('counts the moments worth another try, and a game is new until its Review, its deletion or a day later', async () => {
  // White leaves the queen where the pawn takes it.
  const moves = '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qg5 Qxg5';
  const site = lichess([{ id: 'reviewed', at: NOW - 3 * DAY, moves }, { id: 'deleted1', at: NOW - 2 * DAY, moves: '1. d4 d5' }, { id: 'waiting1', at: NOW - DAY, moves: '1. c4 c5' }, { id: 'waiting2', at: NOW - DAY / 2, moves: '1. b3 b6' }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  const first = await c.request('games.new', { look: true });
  // Only the newest three are sent; the game list has them all.
  expect(first.count).toBe(4);
  expect(first.games.map((g) => g.opponent)).toEqual(['rival-waiting2', 'rival-waiting1', 'rival-deleted1']);
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  await c.request('games.delete', { gameId: first.games[2]!.id });
  const next = await c.request('games.new', {});
  expect(next.games.map((g) => [g.opponent, g.moments])).toEqual([['rival-waiting2', 0], ['rival-waiting1', 0], ['rival-reviewed', 1]]);
  const { chance } = await c.request('chances.next', {});
  await c.request('chances.answer', { position: chance!.position, uci: null });
  expect((await c.request('games.new', {})).games.at(-1)).toMatchObject({ moments: 0 });
  await c.request('review.start', { gameId: next.games[2]!.id });
  expect((await c.request('games.new', {})).games.map((g) => g.opponent)).toEqual(['rival-waiting2', 'rival-waiting1']);
  app.clock.advance(DAY);
  expect(await c.request('games.new', {})).toMatchObject({ count: 0, games: [] });
});

it('names the game they have just lost, looks through it before all others, and lets go of it once it was tried', async () => {
  const hangs = '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qg5 Qxg5';
  const old = Array.from({ length: 3 }, (_, i) => ({ id: `older00${i}`, at: NOW - (20 - i) * DAY, moves: hangs }));
  const site = lichess([
    ...old, { id: 'earlier1', at: NOW - 3 * MINUTE, moves: '1. d4 d5 2. Qd3 Nf6 3. Qxh7 Nxh7', lost: true },
    { id: 'clean001', at: NOW - 2 * MINUTE, moves: '1. e4 e5', lost: true },
    ...Array.from({ length: 6 }, (_, i) => ({ id: `won0000${i + 1}`, at: NOW - 9 * MINUTE + i, moves: hangs })),
  ]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app, 'Owner', 'lichess', 0);
  const c = await client(app);
  const news = () => c.request('games.new', {});
  await c.request('games.new', { look: true });
  // The desktop is at work on all of them already, the newest first.
  await c.request('chances.next', {});
  // In the newest one no move is worth another try, so the one before it leads.
  await expect.poll(async () => (await news()).lost, { timeout: 20_000 }).toMatchObject({ opponent: 'rival-earlier1', chance: { opponent: 'rival-earlier1', ply: 5 } });
  expect(rows(app, "SELECT 1 FROM games JOIN game_scans ON game_id = id WHERE source_id LIKE 'won%'").length).toBeLessThan(6);

  const { chance } = (await news()).lost!;
  expect((await c.request('chances.next', { gameId: chance!.gameId })).chance).toEqual(chance);
  // A move hardly anybody finds is asked all the same where it is the only one: it is what decided the game.
  app.app.db.prepare('UPDATE second_chances SET reach = 0.01 WHERE game_id = ?').run(chance!.gameId);
  await expect.poll(async () => (await news()).lost, { timeout: 20_000 }).toMatchObject({ chance: { position: chance!.position } });
  await c.request('chances.answer', { position: chance!.position, uci: 'b1c3' });
  expect((await news()).lost).toBeNull();
  // A win later that evening comes first until its Review is made, and the loss is still there then. Not after a win hours later.
  app.app.db.prepare("DELETE FROM chance_tries").run();
  const wonAt = (at: number) => app.app.db.prepare("UPDATE games SET played_at = ?, moves = 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7' WHERE source_id = 'won00005'").run(new Date(at).toISOString());
  wonAt(NOW + 4 * 60 * MINUTE);
  expect((await news()).lost).toBeNull();
  wonAt(NOW);
  const { id: won } = (await news()).won!;
  expect((await news()).lost).toBeNull();
  await c.request('review.start', { gameId: won });
  expect(await news()).toMatchObject({ lost: { opponent: 'rival-earlier1' } });
  // Tried, it makes room.
  await c.request('chances.answer', { position: chance!.position, uci: 'b1c3' });
  expect((await news()).lost).toBeNull();
  // The same result is a loss for the other side.
  app.app.db.prepare("UPDATE games SET player_side = 'black', played_at = ? WHERE source_id = 'won00006'").run(new Date(NOW + 1).toISOString());
  expect((await news()).lost).toMatchObject({ opponent: 'Owner' });
  // Reviewed, it is done with: the loss before it doesn't take its place at the head of the menu.
  app.app.db.prepare("DELETE FROM chance_tries").run();
  expect((await news()).lost).not.toBeNull();
  await c.request('review.start', { gameId: app.app.db.prepare("SELECT id FROM games WHERE source_id = 'won00006'").get()!.id as number });
  expect((await news()).lost).toBeNull();
});

it('names the newest game when they won it, until its Review is made', async () => {
  const long = '1. d4 d5 2. c4 dxc4 3. e3 b5 4. a4 c6 5. axb5 cxb5 6. Qf3';
  const site = lichess([
    { id: 'lost0001', at: NOW - 4 * MINUTE, moves: long, lost: true },
    { id: 'won00001', at: NOW - 3 * MINUTE, moves: long },
  ]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app, 'Owner', 'lichess', 0);
  const c = await client(app);
  const news = await c.request('games.new', { look: true });
  const id = app.app.db.prepare("SELECT id FROM games WHERE source_id = 'won00001'").get()!.id as number;
  expect(news).toMatchObject({ won: { id, opponent: 'rival-won00001', playerSide: 'white', fen: expect.stringMatching(/^rnbqkbnr\/p3pppp\/8\/1p6\/2pP4\/4PQ2\//) } });

  // A game lost since comes first, and a win that was over before it began has nothing to show.
  const played = (at: number) => app.app.db.prepare("UPDATE games SET played_at = ? WHERE source_id = 'lost0001'").run(new Date(at).toISOString());
  played(NOW);
  expect((await c.request('games.new', {})).won).toBeUndefined();
  played(NOW - 4 * MINUTE);
  app.app.db.prepare("UPDATE games SET moves = 'e2e4 e7e5' WHERE id = ?").run(id);
  expect((await c.request('games.new', {})).won).toBeUndefined();
  app.app.db.prepare("UPDATE games SET moves = 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7' WHERE id = ?").run(id);
  expect((await c.request('games.new', {})).won).toMatchObject({ id });
  await c.request('review.start', { gameId: id });
  expect((await c.request('games.new', {})).won).toBeUndefined();
});

it('counts an unrated chess.com game in no rating and in no count of rated games', async () => {
  // The PGN is the same for both kinds: only the archive tells them apart.
  const game = (id: number, rated: boolean) => ({
    url: `https://www.chess.com/game/live/${id}`, uuid: `uuid-${id}`, rules: 'chess', rated, end_time: (NOW - id * MINUTE) / 1000,
    pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "Owner"]\n[Black "rival"]\n[Result "1-0"]\n[UTCDate "2026.01.01"]\n[WhiteElo "600"]\n[BlackElo "610"]\n[TimeControl "600"]\n\n1. e4 e5 2. ${['Nf3', 'Nc3', 'd3'][id % 3]} 1-0\n`,
  });
  const app = await instance({
    seed: 'empty',
    fetch: async (input) => (String(input).endsWith('/archives')
      ? Response.json({ archives: [`${CHESSCOM}/pub/player/owner/games/2026/01`] })
      : Response.json({ games: [game(1, true), game(2, false), game(3, true)] })),
  });
  link(app, 'Owner', 'chesscom', 0);
  const c = await client(app);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 3 });
  expect(ratingStories(app.app.db)).toMatchObject([{ pool: 'chess_rapid', games: 2 }]);
  expect(rows<{ event: string }>(app, "SELECT substr(pgn, 1, 21) AS event FROM games ORDER BY played_at").map((r) => r.event.trim())).toEqual(['[Event "Live Chess"]', '[Event "Casual game"]', '[Event "Live Chess"]']);
});

it('works from chess.com’s monthly archives too', async () => {
  const base = `${CHESSCOM}/pub/player/owner/games`;
  const game = (id: number, end?: number) => ({
    url: `https://www.chess.com/game/live/${id}`, uuid: `uuid-${id}`, rules: 'chess', ...(end ? { end_time: end / 1000 } : {}),
    pgn: `[White "Owner"]\n[Black "rival"]\n[Result "${end ? '1-0' : '*'}"]\n[UTCDate "2026.01.01"]\n\n1. e4 e5 ${id === 3 ? '2. Nc3' : ''} ${end ? '1-0' : '*'}\n`,
  });
  const january = [game(1, NOW - MINUTE), game(2)];
  const asked: string[] = [];
  const app = await instance({
    seed: 'empty',
    fetch: async (input) => {
      const url = String(input);
      asked.push(url);
      if (url.endsWith('/archives')) return Response.json({ archives: ['2025/10', '2025/12', '2026/01'].map((m) => `${base}/${m}`) });
      return Response.json({ games: url.endsWith('2026/01') ? january : [] });
    },
  });
  link(app, 'Owner', 'chesscom');
  const c = await client(app);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 1, count: 1 });
  expect(asked).toEqual([`${base}/archives`, `${base}/2025/12`, `${base}/2026/01`]);
  january[1] = game(2, NOW + MINUTE);
  january.push(game(3, NOW + 2 * MINUTE));
  app.clock.advance(5 * MINUTE);
  expect(await c.request('games.new', { look: true })).toMatchObject({ arrived: 2, count: 3 });
});

describe('a chess.com that hands out each answer for half an hour, as the real one does', () => {
  interface OnChessCom { id: string; at: number; moves?: string; rated?: boolean; rules?: string; extra?: string }
  const uuid = (id: string) => `${id}-026b-11f2-abce-4e823d01000f`;
  const publicLink = (id: string) => `https://www.chess.com/game/live/${Number.parseInt(id, 36)}`;

  /** After half an hour an answer is made again, or found to hold and handed out with its old date. */
  async function chesscom(games: OnChessCom[]) {
    const base = `${CHESSCOM}/pub/player/owner/games`;
    const pgn = (g: OnChessCom, link: string) => {
      const [date, time] = new Date(g.at).toISOString().split('T') as [string, string];
      const [day, clock] = [date.replaceAll('-', '.'), time.slice(0, 8)];
      return `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "Owner"]\n[Black "rival-${g.id}"]\n[Result "0-1"]\n${g.extra ?? ''}[UTCDate "${day}"]\n[UTCTime "${clock}"]\n[EndDate "${day}"]\n[EndTime "${clock}"]\n[Link "${link}"]\n\n${g.moves ?? '1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:57]}'} 0-1\n`;
    };
    const asked: string[] = [];
    const kept = new Map<string, { made: number; body: string }>();
    const app = await instance({
      seed: 'empty',
      fetch: async (input) => {
        const url = String(input);
        asked.push(url.replace(`${base}/`, ''));
        if (url.endsWith('/archives')) return Response.json({ archives: [`${base}/2026/01`] });
        const now = app.clock.now().getTime();
        const body = url.endsWith('/pgn')
          ? games.toReversed().map((g) => pgn(g, `https://www.chess.com/game/live/${uuid(g.id)}`)).join('\n\n')
          : JSON.stringify({ games: games.map((g) => ({ url: publicLink(g.id), uuid: uuid(g.id), rules: g.rules ?? 'chess', rated: g.rated ?? true, end_time: g.at / 1000, pgn: pgn(g, `https://www.chess.com/game/live/${uuid(g.id)}`) })) });
        const last = kept.get(url);
        const answer = last && (now - last.made < 30 * MINUTE || last.body === body) ? last : { made: now, body };
        kept.set(url, answer);
        const [, day, month, year, time] = /, (\d+) (\w+) (\d+) (\S+)/.exec(new Date(answer.made).toUTCString())!;
        return new Response(answer.body, { headers: { 'last-modified': `Thursday, ${day}-${month}-${year} ${time} GMT+0000` } });
      },
    });
    link(app, 'Owner', 'chesscom');
    const c = await client(app);
    return {
      app, c, asked,
      play: (g: Omit<OnChessCom, 'at'>) => games.push({ ...g, at: app.clock.now().getTime() }),
      look: async () => {
        asked.length = 0;
        return c.request('games.new', { look: true });
      },
      pgns: () => rows<{ pgn: string }>(app, "SELECT pgn FROM games WHERE source = 'chesscom' ORDER BY played_at, id").map((r) => r.pgn),
    };
  }

  it('finds the game lost since the app last looked, once, and says when it can’t', async () => {
    const { app, look, play, asked, pgns } = await chesscom([{ id: 'aaaaaaa1', at: NOW - 60 * MINUTE }]);
    const first = await look();
    expect(first).toMatchObject({ arrived: 1 });
    expect(first.late).toBeUndefined();
    // Its answer was new: nothing more to ask.
    expect(asked).toEqual(['archives', '2026/01']);

    app.clock.advance(10 * MINUTE);
    play({ id: 'aaaaaaa2', rated: false });
    app.clock.advance(MINUTE);
    play({ id: 'aaaaaab2', moves: '1. e4 c5' });
    app.clock.advance(MINUTE);
    const second = await look();
    expect(asked).toEqual(['archives', '2026/01', '2026/01/pgn']);
    expect(second).toMatchObject({ arrived: 2, lost: { opponent: 'rival-aaaaaab2' } });
    expect(second.late).toBeUndefined();

    // Another within the same half hour: now both answers are old.
    app.clock.advance(10 * MINUTE);
    play({ id: 'aaaaaaa3', moves: '1. d4 d5' });
    app.clock.advance(2 * MINUTE);
    expect(await look()).toMatchObject({ arrived: 0, late: true });
    expect(await (await client(app)).request('games.new', {})).toMatchObject({ late: true });

    // Then the site's answer is new again: the game is there, and those from the file are whole.
    app.clock.advance(20 * MINUTE);
    const last = await look();
    expect(last).toMatchObject({ arrived: 1, count: 4 });
    expect(last.late).toBeUndefined();
    expect(pgns()).toHaveLength(4);
    expect(pgns()[1]).toContain('[Event "Casual game"]');
    expect(pgns()[1]).toContain(`[Link "${publicLink('aaaaaaa2')}"]`);

    // An answer older than half an hour was checked again and holds: nothing more is asked, nothing said.
    app.clock.advance(3 * 60 * MINUTE);
    expect((await look()).late).toBeUndefined();
    expect(asked).toEqual(['archives', '2026/01']);
  });

  it('leaves variants in the file alone, and a game the Player pasted or deleted meanwhile', async () => {
    const { app, c, look, play, pgns } = await chesscom([{ id: 'aaaaaaa1', at: NOW - 60 * MINUTE }]);
    await look();
    app.clock.advance(5 * MINUTE);
    play({ id: 'odds0001', rules: 'oddschess', extra: '[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/1PPPPPPP/1NBQKBNR w Kkq - 0 1"]\n' });
    play({ id: 'pasted01', moves: '1. d4 d5 2. c4 e6' });
    const { game } = await c.request('games.importPgn', { pgn: `[White "Owner"]\n[Black "rival-pasted01"]\n[Result "0-1"]\n[Link "${publicLink('pasted01')}"]\n\n1. d4 d5 2. c4 e6 0-1` });
    app.clock.advance(5 * MINUTE);
    expect(await look()).toMatchObject({ arrived: 0 });
    play({ id: 'deleted1', moves: '1. c4 c5' });
    // The file was made a moment ago; half an hour later both answers are new, and the paste gets its place on the site.
    app.clock.advance(31 * MINUTE);
    const { arrived, games } = await look();
    expect(arrived).toBe(1);
    expect(rows(app, 'SELECT source FROM games WHERE id = ?', game.id)).toEqual([{ source: 'chesscom' }]);
    expect(pgns()).toHaveLength(3);
    await c.request('games.delete', { gameId: games[0]!.id });
    app.clock.advance(MINUTE);
    expect(await look()).toMatchObject({ arrived: 0 });
    expect(pgns()).toHaveLength(2);
  });
});

it('keeps how long each move took, and adds it to a game that was saved without', async () => {
  const timed = { id: 'withtime', at: NOW - DAY, moves: '1. e4 { [%clk 0:10:00] } 1... e5 { [%clk 0:09:58] } 2. Nf3 { [%clk 0:09:55] }' };
  const site = lichess([timed]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  await c.request('games.new', { look: true });
  expect(site.asked.find((u) => u.pathname.startsWith('/api/games/user/'))!.searchParams.get('clocks')).toBe('true');
  const saved = () => rows<{ pgn: string }>(app, "SELECT pgn FROM games WHERE source_id = 'withtime'")[0]!.pgn;
  const pgn = saved();
  expect(pgn).toContain('1. e4 {[%clk 0:10:00]} e5 {[%clk 0:09:58]} 2. Nf3 {[%clk 0:09:55]} 1-0');
  const { db } = app.app;
  const again = async (as: string) => {
    db.prepare("UPDATE games SET pgn = ? WHERE source_id = 'withtime'").run(as);
    db.prepare("DELETE FROM meta WHERE key LIKE 'look:%'").run();
    await c.request('games.new', { look: true });
    return saved();
  };
  expect(await again(pgn.replace(/ \{.*?\}/g, ''))).toBe(pgn);
  // The Player's own paste of it, with what they wrote.
  const own = pgn.replace(/ \{.*?\}/g, '').replace('Nf3', 'Nf3 {My plan}');
  expect(await again(own)).toBe(own);
});

describe('the past year, for the Player’s rating', () => {
  const past = [{ id: 'ancient1', at: NOW - 400 * DAY }, { id: 'inayear1', at: NOW - 300 * DAY }, { id: 'inayear2', at: NOW - 60 * DAY }, { id: 'recent01', at: NOW - DAY }];
  const fetched = async (c: Awaited<ReturnType<typeof client>>) => expect.poll(async () => (await c.request('play.rating', {})).fetching).toBe(false);

  it('comes in once the Player looks at their rating, once, and none of it counts as new', async () => {
    const site = lichess(past);
    const app = await instance({ seed: 'empty', fetch: site.fetch });
    link(app);
    const c = await client(app);
    // Before the first look there is nothing to add the past to.
    expect(await c.request('play.rating', {})).toEqual({ stories: [], fetching: false });
    await c.request('games.new', { look: true });
    expect(fromSite(app)).toEqual(['recent01']);
    expect((await c.request('play.rating', {})).fetching).toBe(true);
    await fetched(c);
    expect(fromSite(app)).toEqual(['inayear1', 'inayear2', 'recent01']);
    expect(await c.request('games.new', {})).toMatchObject({ count: 1 });
    const asked = site.asked.length;
    expect(exports(site).at(-1)!.search).toContain(`since=${NOW - 365 * DAY}&until=${NOW - 30 * DAY}`);
    await c.request('play.rating', {});
    expect(site.asked).toHaveLength(asked);
    // The looks go on from where they were.
    app.clock.advance(5 * MINUTE);
    await c.request('games.new', { look: true });
    expect(exports(site).at(-1)!.searchParams.get('since')).toBe(String(NOW - DAY));
  });

  it('waits after a failure, then carries on', async () => {
    const site = lichess(past);
    const app = await instance({ seed: 'empty', fetch: site.fetch });
    link(app);
    const c = await client(app);
    await c.request('games.new', { look: true });
    site.down = 429;
    await c.request('play.rating', {});
    await fetched(c);
    const asked = site.asked.length;
    await c.request('play.rating', {});
    expect(site.asked).toHaveLength(asked);
    site.down = undefined;
    app.clock.advance(5 * MINUTE);
    expect((await c.request('play.rating', {})).fetching).toBe(true);
    await fetched(c);
    expect(fromSite(app)).toHaveLength(3);
  });

  it('gives way to an import by username, which leaves nothing to fetch', async () => {
    const site = lichess(past);
    const app = await instance({ seed: 'empty', fetch: site.fetch });
    link(app);
    const c = await client(app);
    await c.request('games.new', { look: true });
    site.held = new Promise(() => {});
    const before = site.asked.length;
    expect((await c.request('play.rating', {})).fetching).toBe(true);
    await expect.poll(() => site.asked.length).toBe(before + 1);
    site.held = undefined;
    expect(await c.request('games.importUser', { site: 'lichess', username: 'Owner' })).toMatchObject({ imported: 3 });
    expect((await c.request('play.rating', {})).fetching).toBe(false);
    expect(site.asked).toHaveLength(before + 2);
  });

  it('reads only the months it needs from chess.com', async () => {
    const base = `${CHESSCOM}/pub/player/owner/games`;
    const asked: string[] = [];
    const app = await instance({
      seed: 'empty',
      fetch: async (input) => {
        asked.push(String(input));
        return Response.json(String(input).endsWith('/archives') ? { archives: ['2024/12', '2025/01', '2025/12', '2026/01'].map((m) => `${base}/${m}`) } : { games: [] });
      },
    });
    link(app, 'Owner', 'chesscom');
    const c = await client(app);
    await c.request('games.new', { look: true });
    asked.length = 0;
    await c.request('play.rating', {});
    await fetched(c);
    expect(asked).toEqual([`${base}/archives`, `${base}/2025/01`, `${base}/2025/12`]);
  });
});

it('links an account the site can’t be asked about now, and brings its rating, which gives the level, with the first games', async () => {
  const site = lichess([{ id: 'aaaaaaa1', at: NOW - DAY }]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  const phone = await client(app);
  site.down = 429;
  const rating = { site: 'lichess', username: 'Owner' } as const;
  await expect(phone.request('profile.update', { rating })).rejects.toMatchObject({ code: 'rate-limited' });
  expect((await phone.request('profile.get', {})).ratingSource).toBeNull();
  expect(await phone.request('profile.update', { level: 'club', rating: { ...rating, later: true } })).toMatchObject({ level: 'club', rating: null, ratingSource: rating });
  // Still busy: nothing comes, and nothing is said.
  expect((await phone.request('games.new', { look: true })).arrived).toBe(0);

  site.down = undefined;
  app.clock.advance(5 * MINUTE);
  expect((await phone.request('games.new', { look: true })).arrived).toBe(1);
  expect(await phone.request('profile.get', {})).toMatchObject({ level: 'casual', rating: 1500, ratingSource: rating });
});

it('never links a username the site doesn’t know, also when asked to link it later', async () => {
  const site = lichess([]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  const phone = await client(app);
  site.down = 404;
  await expect(phone.request('profile.update', { rating: { site: 'lichess', username: 'Nobody', later: true } })).rejects.toMatchObject({ code: 'unknown-user' });
  expect((await phone.request('profile.get', {})).ratingSource).toBeNull();
});

it('says first that a game was resigned while the Player stood no worse, unless they left it early or have played it on', async () => {
  const level = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. d3 O-O 6. Nc3 d6 7. h3 h6 8. a3 a6 9. Be3 Bxe3 10. fxe3 Be6';
  const site = lichess([
    { id: 'behind01', at: NOW - 3 * MINUTE, moves: `${level} 11. Bxe6 fxe6 12. Qe1 Qd7 13. Qg3 Qf7 14. Qxg7+ Qxg7`, lost: true },
    { id: 'level001', at: NOW - 2 * MINUTE, moves: level, lost: true },
    { id: 'early001', at: NOW - MINUTE, moves: '1. e4 e5 2. Nf3 Nc6', lost: true },
  ]);
  const app = await instance({ seed: 'empty', fetch: site.fetch });
  link(app);
  const c = await client(app);
  const lost = async () => (await c.request('games.new', {})).lost;
  await c.request('games.new', { look: true });
  await expect.poll(lost, { timeout: 20_000 }).toMatchObject({ opponent: 'rival-level001', chance: null, resigned: { playerSide: 'white', stood: expect.stringMatching(/^(level|better)$/) } });
  const { moves, startFen } = (await lost())!.resigned!;
  const end = playLine(startFen, moves).at(-1)!.fenAfter;
  await c.request('games.saveEngineGame', { game: { clientId: 'played-on', playerSide: 'white', strength: 1000, startFen: end, moves: ['b2b3'], result: '0-1', termination: 'resignation', startedAt: new Date(NOW).toISOString(), finishedAt: new Date(NOW).toISOString() } });
  // Then the mistakes: the queen given away in the game before it.
  await expect.poll(lost, { timeout: 20_000 }).toMatchObject({ opponent: 'rival-behind01', chance: { ply: 27 } });
});
