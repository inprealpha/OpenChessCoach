// The plan of the Coach's that the Player keeps: its steps by name, one for each time they sit down.
import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { planLine } from '../src/plan.ts';
import { client, instance } from './helpers.ts';

const STEPS = ['Safe moves', 'Lesson: Pins', 'Safe moves', 'Game: somebody of your level'];

/** What the Player does somewhere in the app, an hour after the last thing. */
function doing(app: Awaited<ReturnType<typeof instance>>) {
  const { db, context } = app.app;
  const at = () => context.clock.now().toISOString();
  const pass = (hours: number) => app.clock.advance(hours * 3_600_000);
  const tried = (level: number | null) => () => { pass(1); db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held, rules, level) VALUES ('x', ?, 'e2e4', 'Best', 1, 0, 0, 1, ?)").run(at(), level); };
  const game = (source: string) => () => {
    pass(1);
    db.prepare("INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, date_known, imported_at) VALUES ('imported', ?, ?, '', ?, 'e2e4 e7e5', 'me', 'they', 'white', '1-0', '', ?, 1, ?)").run(source, at(), INITIAL_FEN, at(), at());
  };
  return {
    pass,
    safeMoves: tried(1200),
    secondChance: tried(null),
    engineGame: game('engine'),
    gameElsewhere: game('lichess'),
    lesson: (id: string) => { pass(1); db.prepare('INSERT INTO lesson_progress (lesson_id, step, completed, updated_at) VALUES (?, 9, 1, ?)').run(id, at()); },
  };
}

async function setUp() {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const ask = (plan: string[] | undefined, more: Partial<CoachRequest> = {}) => {
    app.coach.script({ kind: 'reply', reply: { text: 'A few evenings.', ...(plan ? { plan } : {}) } });
    return c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'Make me a plan', ...more });
  };
  return { app, c, ask, keep: (names: string[] | null) => c.request('play.keepPlan', { names }), skip: (past: number) => c.request('play.skipStep', { past }), now: () => c.request('play.plan', {}), told: () => planLine(app.app.context), ...doing(app) };
}

it('gives an answer the steps that open something, and no plan of fewer than two', async () => {
  const { ask } = await setUp();
  const reply = await ask([...STEPS, 'Learn the Sicilian']);
  expect(reply.plan?.map((s) => s.name)).toEqual(STEPS);
  expect(reply.plan?.[1]?.start).toEqual({ kind: 'lesson', id: 'pins', name: 'Pins' });
  expect(reply).not.toHaveProperty('planned');
  for (const plan of [undefined, [], ['Safe moves', 'Learn the Sicilian']]) expect(await ask(plan)).not.toHaveProperty('plan');
});

it('goes on when a step is done, wherever they did it, and keeps one plan', async () => {
  const { keep, now, told, c, safeMoves, secondChance, lesson, engineGame, pass } = await setUp();
  expect(await now()).toBeNull();
  expect(told()).toEqual([]);
  expect(await keep(STEPS)).toMatchObject({ past: [], today: false, next: STEPS.map((name) => ({ name })) });
  // Something else is no step.
  secondChance();
  expect(await now()).toMatchObject({ past: [], today: false });
  safeMoves();
  safeMoves();
  expect(await now()).toMatchObject({ past: [{ name: 'Safe moves', did: true }], today: true, next: [{ name: 'Lesson: Pins' }, {}, {}] });
  expect(told()).toEqual(['Today, they kept a plan of yours: Safe moves; Lesson: Pins; Safe moves; Game: somebody of your level. Done so far: Safe moves. Next: Lesson: Pins.']);
  // Two in one evening. The same again is meant for another day.
  lesson('pins');
  safeMoves();
  expect(await now()).toMatchObject({ past: [{}, { name: 'Lesson: Pins', did: true }], today: true, next: [{ name: 'Safe moves' }, {}] });
  // Two days off leave them where they were.
  pass(48);
  expect(await now()).toMatchObject({ past: [{}, {}], today: false });
  safeMoves();
  engineGame();
  expect(await now()).toMatchObject({ past: STEPS.map((name) => ({ name, did: true })), next: [] });
  expect(told()[0]).toContain('They are through it.');
  for (const names of [['Safe moves'], ['Safe moves', 'Learn the Sicilian'], Array<string>(8).fill('Safe moves')]) await expect(keep(names)).rejects.toThrow('no plan');
  await expect(c.request('play.keepPlan', { names: 'Safe moves' as unknown as string[] })).rejects.toThrow('no plan');
  expect((await keep(['Second chances', 'Safe moves']))?.past).toEqual([]);
  expect(await keep(null)).toBeNull();
  expect(told()).toEqual([]);
});

it('skips one step however often or late a screen says so, and the Coach hears which', async () => {
  const { keep, skip, told } = await setUp();
  await keep(STEPS);
  expect(await skip(0)).toMatchObject({ past: [{ name: 'Safe moves', did: false }], today: false, next: [{ name: 'Lesson: Pins' }, {}, {}] });
  expect((await skip(0))?.past).toHaveLength(1);
  expect(told()[0]).toContain('Nothing done of it yet. Skipped: Safe moves. Next: Lesson: Pins.');
  for (const past of [1, 2, 3, 4]) await skip(past);
  expect((await skip(4))?.next).toEqual([]);
});

it('asks for no game where they have played one elsewhere, and still has a step for that evening', async () => {
  const { keep, now, gameElsewhere } = await setUp();
  await keep(['Game: somebody of your level', 'Safe moves']);
  gameElsewhere();
  expect(await now()).toMatchObject({ past: [{ did: true }], today: false, next: [{ name: 'Safe moves' }] });
});

it('passes over a Lesson they finished before', async () => {
  const { keep, now, lesson, safeMoves } = await setUp();
  await keep(STEPS);
  lesson('pins');
  safeMoves();
  expect(await now()).toMatchObject({ past: [{ name: 'Safe moves' }, { name: 'Lesson: Pins', did: true }], next: [{ name: 'Safe moves' }, {}] });
});

it('knows a step as done that its doing takes off the list: a lost win won since, a position just tried', async () => {
  const { app, keep, now, told, secondChance, safeMoves } = await setUp();
  const { db } = app.app;
  const moves = ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5', 'b8c6', 'g1f3', 'd7d6', 'g5g3', 'g8f6'];
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  db.prepare(`INSERT INTO games (id, kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES (1, 'imported', 'pgn', 'g1', ?, ?, ?, 'Us', 'Them', 'white', '0-1', '', '2025-12-11T10:00:00Z', '2025-12-31')`).run('[Site "https://lichess.org/x"]\n[TimeControl "600+0"]\n[Termination "Normal"]\n\n1. e4 *', INITIAL_FEN, moves.join(' '));
  db.prepare("INSERT INTO game_turns (game_id, turns, ideas, ended) VALUES (1, '[[9, 0.8, 0, 0]]', '[]', -500)").run();
  const WIN = 'Game: win one that got away';
  expect(await keep([WIN, 'Safe moves'])).toMatchObject({ next: [{ name: WIN }, {}] });
  app.clock.advance(3_600_000);
  db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('engine', 'engine', 'won', '', ?, 'd2d3', 'You', 'Engine', 'white', '1-0', '', ?, ?)`).run(playLine(INITIAL_FEN, moves.slice(0, 8)).at(-1)!.fenAfter, app.clock.now().toISOString(), app.clock.now().toISOString());
  expect(await now()).toMatchObject({ past: [{ name: WIN, did: true }], today: true, next: [{ name: 'Safe moves' }] });
  expect(told()[0]).toContain(`Done so far: ${WIN}.`);
  // The position that a plan asks for can come first among the second chances: the step before it asked it.
  const again = { at: app.clock.now().toISOString(), names: ['Second chances', 'Again: Italian Game, 3. Qg4', 'Safe moves'], starts: [{ kind: 'chances' }, { kind: 'again', position: 'x' }, { kind: 'safe-moves' }], past: [] };
  db.prepare("UPDATE meta SET value = ? WHERE key = 'kept-plan'").run(JSON.stringify(again));
  secondChance();
  expect(await now()).toMatchObject({ past: [{ did: true }, { did: true }], next: [{ name: 'Safe moves' }] });
  // Gone without having been tried, nobody did it.
  db.prepare("UPDATE meta SET value = ? WHERE key = 'kept-plan'").run(JSON.stringify({ ...again, starts: again.starts.with(1, { kind: 'again', position: 'y' }) }));
  safeMoves();
  expect(await now()).toMatchObject({ past: [{ did: true }, { did: false }, { did: true }] });
});

it('puts a habit before the one that builds on it, and leaves other Lessons as they were named', async () => {
  const { ask, lesson } = await setUp();
  const plan = async (names: string[]) => (await ask(names)).plan?.map((s) => s.name);
  const [spot, check, look] = ['Lesson: Spot the threat', 'Lesson: Blunder check', 'Lesson: Checks, captures and threats'] as const;
  expect(await plan(['Safe moves', check, 'Safe moves'])).toEqual(['Safe moves', spot, 'Safe moves']);
  expect(await plan([check, 'Safe moves', spot])).toEqual([spot, 'Safe moves', check]);
  expect(await plan([look, 'Safe moves', check, spot])).toEqual([spot, 'Safe moves', check, look]);
  // Below somebody who wants rook endgames, though they never took it.
  expect(await plan(['Lesson: Skewers', 'Safe moves'])).toEqual(['Lesson: Skewers', 'Safe moves']);
  lesson('threats');
  expect(await plan([check, 'Safe moves'])).toEqual([check, 'Safe moves']);
});
