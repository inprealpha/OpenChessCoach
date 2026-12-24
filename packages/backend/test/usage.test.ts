import { afterEach, expect, it, vi } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { practiceDay } from '@chess-coach/shared/second-chance';
import type { DayOfUse } from '@chess-coach/shared/usage';
import { serveLocally, type LocalService } from '../../../scripts/usage-service/local.ts';
import { handlers } from '../src/handlers/index.ts';
import { CoachRouter } from '../src/coach/router.ts';
import { usageAddress } from '../src/usage.ts';
import { client, instance, rows } from './helpers.ts';

const DAY = 86_400_000;
const services: LocalService[] = [];
afterEach(async () => {
  for (const s of services.splice(0)) await s.close();
});

/** A desktop with the real service on this machine. `down` makes the service unreachable. */
async function shared() {
  const state = { down: false, posts: 0 };
  let clock: () => number = Date.now;
  const service = await serveLocally({ now: () => clock() });
  services.push(service);
  const app = await instance({
    usageAddress: service.url,
    fetch: async (input, init) => {
      state.posts++;
      if (state.down) throw new TypeError('fetch failed');
      return fetch(input, init);
    },
  });
  clock = () => app.clock.now().getTime();
  const days = () => (service.db.prepare('SELECT data FROM days ORDER BY day').all() as { data: string }[]).map((r) => JSON.parse(r.data) as DayOfUse);
  return { app, c: await client(app), state, days, usage: app.app.context.usage };
}

it('asks nobody and sends nothing while the app has no address', async () => {
  const fetched = vi.fn<typeof fetch>();
  const app = await instance({ fetch: fetched });
  const c = await client(app);
  expect(await c.request('usage.get', {})).toMatchObject({ available: false, share: null });
  await c.request('usage.share', { share: true });
  await app.app.context.usage.send();
  expect(fetched).not.toHaveBeenCalled();
  expect(usageAddress({})).toBe('');
});

it('sends nothing before a yes, or after a no', async () => {
  const { app, c, state, usage } = await shared();
  await c.request('usage.opened', { screen: 'menu' });
  expect(await c.request('usage.get', {})).toMatchObject({ available: true, share: null });
  await usage.send();
  expect(await c.request('usage.share', { share: false })).toMatchObject({ share: false });
  await usage.send();
  expect(state.posts).toBe(0);
  // A no before any yes makes no number either.
  expect(rows<{ value: string }>(app, "SELECT value FROM meta WHERE key = 'usage'")).toEqual([{ value: '{"share":false}' }]);
});

it('sends the day in numbers once the Player says yes, exactly as it shows it, and again only when it changes', async () => {
  const { app, c, state, days, usage } = await shared();
  await c.request('usage.opened', { screen: 'menu' });
  await c.request('usage.opened', { screen: 'lesson' });
  app.clock.advance(60_000);
  await c.request('usage.opened', { screen: 'menu' });
  await c.request('lessons.update', { lessonId: 'fork', step: 2, completed: false });
  await c.request('usage.share', { share: true });
  await usage.send();
  const [sent, ...more] = days();
  expect(more).toEqual([]);
  expect(sent).toMatchObject({ day: '2026-01-01', screens: { lesson: 1, menu: 2 }, last: 'menu', counts: { lessonsPartWay: 1 }, failed: {} });
  // Only numbers, yes or no, and the fixed words: no opponent, username, opening, position or path.
  expect(Object.keys(sent!).sort()).toEqual(['app', 'coach', 'counts', 'day', 'failed', 'id', 'last', 'linked', 'phone', 'screens', 'system']);
  const { today } = await c.request('usage.get', {});
  expect(today).toEqual(expect.arrayContaining([`Random number: ${sent!.id}`, 'Screens opened: Lesson 1, Main menu 2', 'Last screen: Main menu', 'Lessons stopped partway: 1']));

  const { posts } = state;
  await usage.send();
  expect(state.posts).toBe(posts);
  app.clock.advance(60_000);
  await c.request('usage.opened', { screen: 'board' });
  await usage.send();
  expect(days()).toMatchObject([{ last: 'board' }]);
});

it('leaves out days before the yes and days without use, and catches up after being away', async () => {
  const { app, c, state, days, usage } = await shared();
  await c.request('usage.opened', { screen: 'menu' });
  app.clock.advance(DAY);
  await c.request('usage.share', { share: true });
  await c.request('usage.opened', { screen: 'lessons' });
  await usage.send();
  state.down = true;
  app.clock.advance(DAY);
  await c.request('usage.opened', { screen: 'games' });
  expect(await usage.send()).toBe(false);
  app.clock.advance(2 * DAY);
  state.down = false;
  await usage.send();
  expect(days().map((d) => [d.day, d.last])).toEqual([['2026-01-02', 'lessons'], ['2026-01-03', 'games']]);
});

it('has everything deleted when the Player stops, also when the service is away at first', async () => {
  const { app, c, state, days, usage } = await shared();
  await c.request('usage.opened', { screen: 'menu' });
  await c.request('usage.share', { share: true });
  await usage.send();
  const [{ id }] = days() as [DayOfUse];
  state.down = true;
  expect(await c.request('usage.share', { share: false })).toMatchObject({ share: false });
  await usage.send();
  expect(days()).toHaveLength(1);
  state.down = false;
  await c.request('usage.opened', { screen: 'board' });
  await usage.send();
  expect(days()).toEqual([]);
  expect(rows<{ value: string }>(app, "SELECT value FROM meta WHERE key = 'usage'")).toEqual([{ value: '{"share":false}' }]);
  // A later yes starts over with another number.
  await c.request('usage.share', { share: true });
  await usage.send();
  expect(days()[0]!.id).not.toBe(id);
});

it('counts the Coach’s answers in a Lesson, and those the Player went on without', async () => {
  const { app, c, days, usage } = await shared();
  await c.request('usage.share', { share: true });
  const turn = { fen: INITIAL_FEN, recentMoves: [], playerSide: 'white' as const, moveUci: 'e2e4', lesson: { lessonId: 'fork', opening: 'Forks', notes: '', popularity: [], isLessonMove: true } };
  await c.request('coach.ask', { job: 'lesson-turn', ...turn });
  const waits = vi.spyOn(app.app.context.coach, 'ask').mockImplementation(() => new Promise(() => {}));
  // The first request of a new connection, so its id is 1.
  for (const job of ['lesson-turn', 'why'] as const) {
    const other = await client(app);
    const left = other.request('coach.ask', { job, ...turn });
    left.catch(() => undefined);
    await expect.poll(() => waits.mock.calls.length).toBeGreaterThan(0);
    waits.mockClear();
    expect(await other.request('coach.cancel', { requestId: '1' })).toEqual({ cancelled: true });
    await expect(left).rejects.toMatchObject({ code: 'cancelled' });
  }
  await usage.send();
  expect(days()[0]!.counts).toMatchObject({ lessonWords: 2, lessonWordsLeft: 1, questions: 0 });
  app.clock.advance(DAY);
  expect(usage.day(practiceDay(app.clock.now().getTime()), 'x').counts).toMatchObject({ lessonWords: 0, lessonWordsLeft: 0 });
});

it('says the Coach is off when the app was started without one, whatever is saved', async () => {
  const app = await instance({ coachPort: new CoachRouter({ providers: {}, initial: 'off', lockedOff: true }) });
  const { today } = await (await client(app)).request('usage.get', {});
  expect(today).toContain('Coach: off');
});

it('counts a request that failed because of a fault, not one that was refused', async () => {
  const { c, usage, days } = await shared();
  const broken = vi.spyOn(handlers, 'profile.get').mockRejectedValue(new Error('a private path'));
  await expect(c.request('profile.get', {})).rejects.toThrow();
  broken.mockRestore();
  await expect(c.request('usage.opened', { screen: '<b>' as 'menu' })).rejects.toThrow('not a screen');
  await c.request('usage.opened', { screen: 'menu' });
  await c.request('usage.share', { share: true });
  await usage.send();
  expect(days()[0]!.failed).toEqual({ 'profile.get': 1 });
});

it('leaves a request alone that the closing app cuts off', async () => {
  const { app: i, c } = await shared();
  let started!: () => void;
  const running = new Promise<void>((resolve) => { started = resolve; });
  let fail!: (err: Error) => void;
  const cut = vi.spyOn(handlers, 'profile.get').mockImplementation(() => new Promise((_, reject) => { fail = reject; started(); }));
  const faults: unknown[] = [];
  const onFault = (err: unknown) => void faults.push(err);
  process.on('unhandledRejection', onFault);
  void c.request('profile.get', {}).catch(() => undefined);
  await running;
  await i.app.close();
  fail(new Error('The Engine stopped.'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  process.off('unhandledRejection', onFault);
  cut.mockRestore();
  expect(faults).toEqual([]);
});
