// The Coach's board: only code puts a position there, and a move to find is never given away.
import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import type { CoachReply, CoachRequest } from '@chess-coach/shared/coach/types';
import type { ScriptedReply } from '../src/coach/fake.ts';
import { client, instance } from './helpers.ts';

type Reply = Extract<ScriptedReply, { kind: 'reply' }>;
const QUEEN_GIVEN = 'e2e4 d7d5 e4d5 d8d5 d1g4 c8g4';

async function setUp() {
  const app = await instance({ seed: 'empty' });
  const { db } = app.app;
  const at = new Date(app.clock.now().getTime() - 86_400_000).toISOString();
  db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('imported', 'pgn', 'g', '1. e4 *', ?, ?, 'a', 'b', 'white', '0-1', 'Scandinavian Defense', ?, ?)`).run(INITIAL_FEN, QUEEN_GIVEN, at, at);
  const c = await client(app);
  const ask = ({ reply = { text: 'Look at this.' }, ...scripted }: Partial<Omit<Reply, 'kind'>>, more: Partial<CoachRequest> = {}): Promise<CoachReply> => {
    app.coach.script({ kind: 'reply', reply, ...scripted });
    return c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'show me', ...more });
  };
  return { app, ask };
}

it('shows a move of one of their games, with arrows and a line that the Engine or the game knows', async () => {
  const { ask } = await setUp();
  const { board, arrows, stripped } = await ask({
    show: { day: 'Yesterday', move: '3. Qg4' },
    reply: { text: 'You gave the queen away.', arrows: [{ uci: 'd1g4', brush: 'red' }, { uci: 'a2a4', brush: 'green' }], line: ['Qg4', 'Bxg4', 'a4'] },
  });
  expect(board).toMatchObject({ moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'], side: 'white', gameId: 1, line: ['d1g4', 'c8g4'] });
  expect(board).not.toHaveProperty('find');
  expect(arrows).toEqual([{ from: 'd1', to: 'g4', brush: 'red' }]);
  expect(stripped).toBe(1);
});

it('shows an opening by its moves, and nothing for moves that can’t be played or a game that isn’t there', async () => {
  const { ask } = await setUp();
  expect((await ask({ show: { opening: ['e4', 'd5', 'exd5', 'Qxd5'] } })).board).toMatchObject({ title: expect.stringContaining('Scandinavian'), side: 'white', moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'] });
  for (const show of [{ opening: ['e4', 'Ke4'] }, { day: 'Yesterday', move: '3. Nc3' }, { day: 'Friday 1 May', move: '3. Qg4' }, {}]) expect((await ask({ show })).board).toBeUndefined();
});

it('steps through a move that only an earlier board of the same answer showed', async () => {
  const { ask } = await setUp();
  const line = ['Nd4', 'Nxe5', 'Qg5'];
  const show = { opening: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] };
  const { board, arrows } = await ask({ show: [{ opening: [...show.opening, ...line] }, show], reply: { text: 'A trap.', arrows: [{ uci: 'c6d4', brush: 'blue' }], line } });
  expect(board).toMatchObject({ moves: { length: 5 }, line: ['c6d4', 'f3e5', 'd8g5'] });
  expect(arrows).toEqual([{ from: 'c6', to: 'd4', brush: 'blue' }]);
});

it('tells nobody the move to find: not in the words, an arrow or a line', async () => {
  const { ask } = await setUp();
  const show = { day: 'Yesterday', move: '3. Qg4', find: true };
  const told = await ask({ show, reply: { text: 'Play Nc3 here.', arrows: [{ uci: 'b1c3', brush: 'green' }], line: ['Nc3'] } });
  expect(told).toMatchObject({ text: 'What would you play here?', arrows: [], board: { find: true, played: 'd1g4' } });
  expect(told.board).not.toHaveProperty('line');
  expect((await ask({ show, reply: { text: 'You have White.' } })).text).toBe('You have White.');
  // Not a move of theirs.
  expect((await ask({ show: { ...show, move: '2… Qxd5' } })).board).toBeUndefined();
});

it('tells the Coach what is on the board when they ask on, and takes a line for it', async () => {
  const { app, ask } = await setUp();
  const board = { startFen: INITIAL_FEN, moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'], side: 'white' as const, title: 'T' };
  const { board: again } = await ask({ reply: { text: 'It comes out with tempo.', line: ['Nc3'] } }, { board: { ...board, find: true, tried: 'd1g4' } });
  expect(app.coach.onBoard).toMatch(/The Player tried 3\. Qg4/);
  expect(again).toMatchObject({ title: 'T', line: ['b1c3'] });
  expect((await ask({}, { board })).board).toBeUndefined();
});
