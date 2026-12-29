// The button under an answer: the Coach picks a name from the desktop's list, and code finds what it opens.
import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { FROM_HERE, THIS_AGAIN, type CoachReply, type CoachRequest } from '@chess-coach/shared/coach/types';
import type { ScriptedReply } from '../src/coach/fake.ts';
import { client, instance } from './helpers.ts';

type Reply = Extract<ScriptedReply, { kind: 'reply' }>;

async function setUp() {
  const app = await instance({ seed: 'empty' });
  const { db } = app.app;
  const at = new Date(app.clock.now().getTime() - 86_400_000).toISOString();
  for (let i = 0; i < 5; i++) {
    db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, '1. e4 *', ?, 'e2e4 d7d5 e4d5 d8d5 d1g4 c8g4', 'a', 'b', 'white', ?, 'Scandinavian Defense: Main Line', ?, ?)`).run(`g${i}`, INITIAL_FEN, i ? '1-0' : '0-1', at, at);
  }
  db.prepare("INSERT INTO lesson_progress (lesson_id, step, completed, updated_at) VALUES ('forks', 9, 1, ?)").run(at);
  const c = await client(app);
  const start = async (...of: Parameters<typeof under>): Promise<CoachReply['start']> => (await under(...of)).start;
  const under = async (name: string, show?: Reply['show'], more: Partial<CoachRequest> = {}): Promise<CoachReply> => {
    app.coach.script({ kind: 'reply', reply: { text: 'Do this.', start: name }, ...(show ? { show } : {}) });
    const reply = await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'what now?', ...more });
    expect(reply).not.toHaveProperty('picked');
    return reply;
  };
  return { app, start, under };
}

it('opens what the Coach names from the list, and nothing it made up', async () => {
  const { app, start } = await setUp();
  expect(await start('Safe moves')).toEqual({ kind: 'safe-moves' });
  expect(await start('Puzzles: Knight forks')).toEqual({ kind: 'puzzles', id: 'knight-forks', name: 'Knight forks' });
  expect(await start('Lesson: Pins')).toEqual({ kind: 'lesson', id: 'pins', name: 'Pins' });
  expect(await start('Game: Scandinavian Defense as White')).toEqual({ kind: 'opening', name: 'Scandinavian Defense', side: 'white' });
  expect(await start('Review: your last loss')).toEqual({ kind: 'review', gameId: 1 });
  // One that is finished, and a set with no Puzzles in it.
  for (const name of ['Lesson: Forks', 'Puzzles: Getting out of check', 'Lesson: Winning']) expect(await start(name)).toBeUndefined();
  expect(app.coach.lastStarts).toContain('Second chances');
});

it('starts from the position on the board, where there is one that it can start from', async () => {
  const { start } = await setUp();
  const board = { startFen: INITIAL_FEN, moves: ['e2e4', 'd7d5'], side: 'white' as const, title: 'T' };
  expect(await start(FROM_HERE, { opening: ['e4', 'e5'] })).toEqual({ kind: 'from-here', startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5'], side: 'white' });
  expect(await start(FROM_HERE, undefined, { board })).toMatchObject({ moves: ['e2e4', 'd7d5'] });
  expect(await start(FROM_HERE)).toBeUndefined();
  // No mistake of theirs.
  expect(await start(THIS_AGAIN, { opening: ['e4', 'e5'] })).toBeUndefined();
});

it('has no button while the Player looks for a move: its name could tell what to look for', async () => {
  const { start } = await setUp();
  expect(await start('Puzzles: Knight forks', { day: 'Yesterday', move: '3. Qg4', which: 1, find: true })).toBeUndefined();
  expect(await start('Puzzles: Knight forks', undefined, { board: { startFen: INITIAL_FEN, moves: ['e2e4'], side: 'black', title: 'T', find: true } })).toBeUndefined();
});

it('says which piece of work an answer advises, where the games to come can show it', async () => {
  const { under } = await setUp();
  expect((await under('Safe moves')).work).toBe('taken');
  expect((await under('Puzzles: Mate in two')).work).toBe('mates');
  expect((await under('Lesson: Pins')).work).toBeUndefined();
  // Nothing practises it: it can only be kept in mind.
  const inMind = await under('Keep in mind: Don’t run out of time');
  expect(inMind.start).toBeUndefined();
  expect(inMind.work).toBe('time');
});
