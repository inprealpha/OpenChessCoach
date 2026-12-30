// The button under an answer: the Coach picks a name from the desktop's list, and code finds what it opens.
import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { FROM_HERE, THIS_AGAIN, withMove, type CoachReply, type CoachRequest } from '@chess-coach/shared/coach/types';
import type { ScriptedReply } from '../src/coach/fake.ts';
import { scanIdle } from '../src/second-chances.ts';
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
  const under = async (name: string, show?: Reply['show'], more: Partial<CoachRequest> = {}, text = 'Do this.'): Promise<CoachReply> => {
    app.coach.script({ kind: 'reply', reply: { text, start: name }, ...(show ? { show } : {}) });
    const reply = await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'what now?', ...more });
    expect(reply).not.toHaveProperty('picked');
    return reply;
  };
  return { app, c, start, under };
}

it('opens what the Coach names from the list, and nothing it made up', async () => {
  const { app, start } = await setUp();
  expect(await start('Safe moves')).toEqual({ kind: 'safe-moves' });
  expect(await start('Puzzles: Knight forks')).toEqual({ kind: 'puzzles', id: 'knight-forks', name: 'Knight forks' });
  expect(await start('Lesson: Pins')).toEqual({ kind: 'lesson', id: 'pins', name: 'Pins' });
  expect(await start('Game: like somebody they know')).toEqual({ kind: 'somebody' });
  expect(await start('Game: Scandinavian Defense as White')).toEqual({ kind: 'opening', name: 'Scandinavian Defense', side: 'white' });
  expect(await start('Review: your last loss')).toEqual({ kind: 'review', gameId: 1 });
  // One that is finished, and a set with no Puzzles in it.
  for (const name of ['Lesson: Forks', 'Puzzles: Getting out of check', 'Lesson: Winning']) expect(await start(name)).toBeUndefined();
  expect(app.coach.lastStarts).toContain('Second chances');
});

it('leads to the second chances of the game that the answer is about, where it has some', async () => {
  const { app, start, c } = await setUp();
  const inGame = { gameId: 1 };
  expect(await start('Second chances', undefined, inGame)).toEqual({ kind: 'chances' });
  await c.request('chances.next', inGame);
  await scanIdle(app.app.context);
  expect(await start('Second chances', undefined, inGame)).toEqual({ kind: 'chances', gameId: 1 });
  expect(await start('Second chances')).toEqual({ kind: 'chances' });
  expect(await start('Safe moves', undefined, inGame)).toEqual({ kind: 'safe-moves' });
  // Not the game they are in, but the only one that the answer names a move of.
  app.app.db.prepare("UPDATE games SET moves = 'e2e4 d7d5 e4d5 d8d5 a2a3' WHERE id > 1").run();
  expect(await start('Second chances', undefined, {}, '3. Qg4 gave the queen away.')).toEqual({ kind: 'chances', gameId: 1 });
});

it('starts from the position on the board, where there is one that it can start from', async () => {
  const { start } = await setUp();
  const board = { startFen: INITIAL_FEN, moves: ['e2e4', 'd7d5'], side: 'white' as const, title: 'T' };
  expect(await start(FROM_HERE.white, { opening: ['e4', 'e5'] })).toEqual({ kind: 'from-here', startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5'], side: 'white' });
  expect(await start(FROM_HERE.white, undefined, { board })).toMatchObject({ moves: ['e2e4', 'd7d5'] });
  expect(await start(FROM_HERE.white)).toBeUndefined();
  // The other side of it, to see how that feels.
  expect(await start(FROM_HERE.black, undefined, { board })).toMatchObject({ moves: ['e2e4', 'd7d5'], side: 'black' });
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

it('offers practice under a question from a Review of their own game, and never that Review', async () => {
  const { app, start } = await setUp();
  const [first] = playLine(INITIAL_FEN, ['e2e4', 'd7d5']).slice(-1);
  const why = (gameId: number, more: Partial<CoachRequest> = {}): Partial<CoachRequest> => ({ job: 'why', fen: first!.fenAfter, recentMoves: ['e4', 'd5'], playerSide: 'white', moveUci: 'e4d5', gameId, ...more });
  expect(await start('Safe moves', undefined, why(2))).toEqual({ kind: 'safe-moves' });
  expect(await start(FROM_HERE.white, undefined, why(2))).toEqual({ kind: 'from-here', startFen: INITIAL_FEN, moves: ['e2e4', 'd7d5'], side: 'white' });
  // Nothing waits to be tried again here, so they play on.
  expect(await start(THIS_AGAIN, undefined, why(2))).toMatchObject({ kind: 'from-here' });
  expect(app.coach.lastStarts).toContain('Review: your last loss');
  // Game 1 is the loss: they are in its Review.
  expect(await start('Safe moves', undefined, why(1))).toEqual({ kind: 'safe-moves' });
  expect(app.coach.lastStarts).not.toContain('Review: your last loss');
  // A newcomer's first question may come under the sample game: it can be played on from as well.
  app.app.db.prepare("UPDATE games SET source = 'sample' WHERE id = 2").run();
  expect(await start(FROM_HERE.white, undefined, why(2))).toMatchObject({ kind: 'from-here', moves: ['e2e4', 'd7d5'], side: 'white' });
  expect(await start(FROM_HERE.black, undefined, why(2))).toMatchObject({ kind: 'from-here', moves: ['e2e4', 'd7d5', 'e4d5'], side: 'black' });
  // The board stands before 1... d5, with Black to play: so do they.
  const { fenBefore } = playLine(INITIAL_FEN, ['e2e4', 'd7d5']).at(-1)!;
  expect(await start(FROM_HERE.black, undefined, why(2, { fen: fenBefore, recentMoves: ['e4'], moveUci: 'd7d5' }))).toMatchObject({ moves: ['e2e4'], side: 'black' });
  expect(await start(FROM_HERE.white, undefined, why(2, { question: '' }))).toBeUndefined();
});
it('plays on from any board they ask about: a line of their own, the Board, a position they just solved', async () => {
  const { start } = await setUp();
  const fen = playLine(INITIAL_FEN, ['e2e4', 'd7d5']).at(-1)!.fenAfter;
  const ask: Partial<CoachRequest> = { job: 'why', fen, recentMoves: ['e4', 'd5'], playerSide: 'white' };
  const from = { kind: 'from-here', startFen: INITIAL_FEN };
  expect(await start(FROM_HERE.white, undefined, ask)).toEqual({ ...from, moves: ['e2e4', 'd7d5'], side: 'white' });
  // A move they found stands on the board, and so does the opponent's. A mistake is taken back.
  expect(await start(FROM_HERE.black, undefined, { ...ask, moveUci: 'e4d5' })).toEqual({ ...from, moves: ['e2e4', 'd7d5', 'e4d5'], side: 'black' });
  expect(await start(FROM_HERE.white, undefined, { ...ask, moveUci: 'f1a6' })).toEqual({ ...from, moves: ['e2e4', 'd7d5'], side: 'white' });
  // Unless they want to prove that it works, which the Coach is told apart.
  expect(await start(withMove('Ba6', 'white'), undefined, { ...ask, moveUci: 'f1a6' })).toEqual({ ...from, moves: ['e2e4', 'd7d5', 'f1a6'], side: 'white' });
  // With the other side they answer it.
  expect(await start(FROM_HERE.black, undefined, { ...ask, moveUci: 'f1a6' })).toEqual({ ...from, moves: ['e2e4', 'd7d5', 'f1a6'], side: 'black' });
  expect(await start(FROM_HERE.white, undefined, { ...ask, playerSide: 'black', moveUci: 'e4d5' })).toEqual({ ...from, moves: ['e2e4', 'd7d5', 'e4d5'], side: 'white' });
  expect(await start(FROM_HERE.white, undefined, { ...ask, fen: INITIAL_FEN, recentMoves: [] })).toEqual({ kind: 'game' });
  // A position nothing led to, and one where the game is over.
  const ending = '8/8/8/4k3/8/8/4P3/4K2R w K - 0 40';
  expect(await start(FROM_HERE.white, undefined, { ...ask, fen: ending, recentMoves: [] })).toEqual({ kind: 'from-here', startFen: ending, moves: [], side: 'white' });
  expect(await start(FROM_HERE.white, undefined, { ...ask, fen: '6k1/R4ppp/8/8/8/8/8/6K1 w - - 0 1', recentMoves: [], moveUci: 'a7a8' })).toBeUndefined();
  // In a Lesson they still look for a move.
  expect(await start(FROM_HERE.white, undefined, { ...ask, lessonFocus: { lesson: 'l', learningGoal: 'g', keyIdea: 'k' } })).toBeUndefined();
});

it('has a won game that got away to win, once there is one, as practice for finishing games', async () => {
  const { app, under } = await setUp();
  const NAME = 'Game: win one that got away';
  expect(await under(NAME)).not.toHaveProperty('start');
  const { db } = app.app;
  db.prepare("UPDATE games SET moves = 'e2e4 e7e5 d1h5 d8g5 h5g5 b8c6 g1f3 d7d6' WHERE id = 1").run();
  db.prepare("INSERT INTO game_turns (game_id, turns, ideas, ended) VALUES (1, '[[7, 0.8, 0, 0]]', '[]', -500)").run();
  expect(await under(NAME)).toEqual(expect.objectContaining({ start: { kind: 'got-away' }, work: 'won-games' }));
  // Under an answer about one game: that game, where it is one of them.
  expect(await under(NAME, undefined, { gameId: 1 })).toMatchObject({ start: { kind: 'got-away', gameId: 1 }, work: 'won-games' });
  expect((await under(NAME, undefined, { gameId: 2 })).start).toEqual({ kind: 'got-away' });
});
