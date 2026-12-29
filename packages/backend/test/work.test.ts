// The piece of work on the main menu: what the Player says yes to stays, and code counts what the games since show.
import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import type { PlayTopic } from '@chess-coach/shared/traits';
import type { FakeClock } from '../src/clock.ts';
import { leftAgain, workSoFar } from '../src/work.ts';
import { client, instance } from './helpers.ts';

const TAKEN = 'taken';
const DAY = 86_400_000;

/** 60 games before today, in half of which the Player left something to be taken. */
async function setUp() {
  const app = await instance({ seed: 'empty' });
  const { db, context } = app.app;
  const clock = context.clock as FakeClock;
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  let n = 0;
  /** `left`: whether something was left to be taken; undefined for a game that wasn't looked through. */
  const play = (left: boolean | undefined, { bullet = false, at = clock.now().getTime() } = {}) => {
    const { lastInsertRowid } = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, ?, ?, 'e2e4', 'Us', 'Them', 'white', '1-0', '', ?, '2025-12-31')`)
      .run(`g${++n}`, `[Site "https://lichess.org/x"]\n[TimeControl "${bullet ? 60 : 600}+0"]\n\n1. e4 *`, INITIAL_FEN, new Date(at).toISOString());
    if (left !== undefined) db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(lastInsertRowid, JSON.stringify([[39, 0, left ? 0.3 : 0, Number(left)]]));
  };
  for (let i = 0; i < 60; i++) play(i % 2 === 0, { at: clock.now().getTime() - DAY * (i + 1) });
  const c = await client(app);
  return { app, clock, play, keep: (topic: PlayTopic | null) => c.request('play.keepWork', { topic }), since: () => workSoFar(context)?.since, c };
}

it('keeps one thing until the Player changes it or drops it', async () => {
  const { app, keep, c } = await setUp();
  expect(await c.request('play.work', {})).toBeNull();
  expect(await keep(TAKEN)).toMatchObject({ topic: 'taken', since: 'Your next game counts.', start: { kind: 'safe-moves' } });
  expect(await keep('time')).toEqual({ topic: 'time', since: 'Your next game counts.' });
  await expect(keep('luck' as PlayTopic)).rejects.toThrow('no piece of work');
  expect(workSoFar(app.app.context)?.topic).toBe('time');
  expect(await keep(null)).toBeNull();
  expect(await c.request('play.work', {})).toBeNull();
});

it('says what the games since show, and calls a change clear only when luck hardly gives it', async () => {
  const { app, clock, play, keep, since } = await setUp();
  await keep(TAKEN);
  const next = (left?: boolean, bullet = false) => { clock.advance(60_000); play(left, { bullet }); return since(); };
  expect(next()).toBe('1 game since, not looked through yet.');
  expect(next(false)).toBe('2 games since, 1 looked through: left nothing.');
  expect(next(true)).toBe('3 games since, 2 looked through: left something in 1.');
  expect(next(true, true)).toBe('4 games since, 2 counted (bullet isn’t): left something in 1.');
  expect(workSoFar(app.app.context)?.before).toBe('Before that, in 50 of 100 games.');
  await keep(TAKEN);
  expect(next(true)).toBe('1 game since: left something.');
  await keep(TAKEN);
  for (let i = 0; i < 5; i++) next(false);
  expect(next(false)).toBe('6 games since: left nothing.');
  for (let i = 0; i < 17; i++) next(false);
  expect(next(false)).toBe('24 games since: left nothing. Clearly fewer than before.');
});

it('tells the Coach of it before anything the Coach said itself', async () => {
  const { app, keep, c } = await setUp();
  await keep(TAKEN);
  const ask = () => c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What should I work on?' });
  await ask();
  await ask();
  expect(app.coach.lastBrief!.told).toEqual([expect.stringMatching(/^Today, they said they would work on this: “Before .*” Your next game counts\.$/), expect.stringContaining('You said:')]);
});

it('says that something was left to be taken again: once a day, on another day of the week, and only to somebody who works on it', async () => {
  const { app, clock, keep } = await setUp();
  const { db } = app.app;
  const at = (daysAgo: number, left = 1) => db.prepare('INSERT INTO chance_tries (position, at, uci, first, repeated, left_taken) VALUES (?, ?, ?, 1, 0, ?)').run(`p${daysAgo}`, new Date(clock.now().getTime() - daysAgo * DAY).toISOString(), 'a2a3', left);
  const says = () => leftAgain(app.app.context, clock.now().getTime());
  at(9);
  at(0);
  await keep(TAKEN);
  // Last week's is over, and a first time is no return.
  expect(says()).toBeUndefined();
  at(3);
  at(2, 0);
  expect(says()).toBe(2);
  await keep('time');
  expect(says()).toBeUndefined();
  await keep(TAKEN);
  at(0);
  expect(says()).toBeUndefined();
});
