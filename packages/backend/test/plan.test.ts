// The plan of the Coach's that the Player keeps: its steps by name, one for each time they sit down.
import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { planLine } from '../src/plan.ts';
import { client, instance } from './helpers.ts';

const STEPS = ['Safe moves', 'Lesson: Pins', 'Safe moves', 'Game: somebody of your level'];

async function setUp() {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const ask = (plan: string[] | undefined, more: Partial<CoachRequest> = {}) => {
    app.coach.script({ kind: 'reply', reply: { text: 'A few evenings.', ...(plan ? { plan } : {}) } });
    return c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'Make me a plan', ...more });
  };
  return { app, c, ask, keep: (names: string[] | null) => c.request('play.keepPlan', { names }), begin: (done: number) => c.request('play.beginStep', { done }), now: () => c.request('play.plan', {}), told: () => planLine(app.app.context) };
}

it('gives an answer the steps that open something, and no plan of fewer than two', async () => {
  const { ask } = await setUp();
  const reply = await ask([...STEPS, 'Learn the Sicilian']);
  expect(reply.plan?.map((s) => s.name)).toEqual(STEPS);
  expect(reply.plan?.[1]?.start).toEqual({ kind: 'lesson', id: 'pins', name: 'Pins' });
  expect(reply).not.toHaveProperty('planned');
  for (const plan of [undefined, [], ['Safe moves', 'Learn the Sicilian']]) expect(await ask(plan)).not.toHaveProperty('plan');
});

it('goes on by one step however often or late a screen says so, and keeps one plan', async () => {
  const { keep, begin, now, told, c } = await setUp();
  expect(await now()).toBeNull();
  expect(told()).toEqual([]);
  expect((await keep(STEPS))?.next.map((s) => s.name)).toEqual(STEPS);
  expect(await begin(0)).toMatchObject({ done: ['Safe moves'], next: [{ name: 'Lesson: Pins' }, { name: 'Safe moves' }, {}] });
  // A second tap, and the phone that still shows the first step.
  await begin(0);
  expect(told()).toEqual(['Today, they kept a plan of yours: Safe moves; Lesson: Pins; Safe moves; Game: somebody of your level. Begun so far: 1 of 4. Next: Lesson: Pins.']);
  for (const done of [1, 2, 3, 4]) await begin(done);
  expect(await now()).toEqual({ done: STEPS, next: [] });
  expect(told()[0]).toContain('They have begun every step of it.');
  for (const names of [['Safe moves'], ['Safe moves', 'Learn the Sicilian'], Array<string>(8).fill('Safe moves')]) await expect(keep(names)).rejects.toThrow('no plan');
  await expect(c.request('play.keepPlan', { names: 'Safe moves' as unknown as string[] })).rejects.toThrow('no plan');
  expect((await keep(['Second chances', 'Safe moves']))?.done).toEqual([]);
  expect(await keep(null)).toBeNull();
  expect(told()).toEqual([]);
});

it('passes over a Lesson they finished meanwhile', async () => {
  const { app, keep, begin, now } = await setUp();
  await keep(STEPS);
  await begin(0);
  app.app.db.prepare("INSERT INTO lesson_progress (lesson_id, step, completed, updated_at) VALUES ('pins', 9, 1, '2026-01-01')").run();
  expect(await now()).toMatchObject({ done: ['Safe moves', 'Lesson: Pins'], next: [{ name: 'Safe moves' }, { name: 'Game: somebody of your level' }] });
});
