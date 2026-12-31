// The Coach's board: only code puts a position there, and a move to find is never given away.
import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import type { CoachReply, CoachRequest } from '@chess-coach/shared/coach/types';
import { BoardTool, type BoardSources } from '../src/coach/board-tool.ts';
import type { ScriptedReply } from '../src/coach/fake.ts';
import { client, instance } from './helpers.ts';

type Reply = Extract<ScriptedReply, { kind: 'reply' }>;
const QUEEN_GIVEN = 'e2e4 d7d5 e4d5 d8d5 d1g4 c8g4';

async function setUp() {
  const app = await instance({ seed: 'empty' });
  const { db } = app.app;
  let n = 0;
  const add = (moves: string, side = 'white', daysAgo = 1) => {
    const at = new Date(app.clock.now().getTime() - daysAgo * 86_400_000 + ++n * 1000).toISOString();
    db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, '1. e4 *', ?, ?, ?, 'b', ?, '0-1', 'Scandinavian Defense', ?, ?)`).run(`g${n}`, INITIAL_FEN, moves, `a${n}`, side, at, at);
  };
  add(QUEEN_GIVEN);
  const c = await client(app);
  /** What reached the Player before the whole answer: its sentences, and "board" where one was put up. */
  const heard: string[] = [];
  const ask = ({ reply = { text: 'Look at this.' }, ...scripted }: Partial<Omit<Reply, 'kind'>>, more: Partial<CoachRequest> = {}): Promise<CoachReply> => {
    app.coach.script({ kind: 'reply', reply, ...scripted });
    heard.length = 0;
    return c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'show me', ...more }, (text, _status, _checked, board) => {
      if (board) heard.push(`board ${board.moves.length}`);
      if (text) heard.push(text);
    });
  };
  return { app, ask, add, heard };
}

it('shows a move of one of their games, with arrows and a line that the Engine or the game knows', async () => {
  const { ask } = await setUp();
  const { board, arrows, stripped } = await ask({
    show: { day: 'Yesterday', move: '3. Qg4' },
    reply: { text: 'You gave the queen away.', arrows: [{ uci: 'd1g4', brush: 'red' }, { uci: 'a2a4', brush: 'green' }], line: ['Qg4', 'Bxg4', 'a4'] },
  });
  expect(board).toMatchObject({ moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'], side: 'white', gameId: 1, title: expect.stringMatching(/^\d+ [\w ]+, before 3\.\u00a0Qg4$/), line: ['d1g4', 'c8g4'] });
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
  expect(told.board!.title).not.toContain('before');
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

it('asks which game is meant when several of one day have the move, and never picks one itself', async () => {
  const { app, ask, add } = await setUp();
  add('e2e4 d7d5 b1c3 d5e4 d1g4 c8g4');
  const show = { day: 'Yesterday', move: '3. Qg4' };
  expect((await ask({ show })).board).toBeUndefined();
  const tool = app.coach.lastBoard!;
  expect((await tool.show(show)).text).toMatch(/^2 of their games of Yesterday have that move.*\nYesterday.*, game 2 of 2 that day\. There: 1\. e4 d5 2\. Nc3 dxe4 3\. Qg4\nYesterday.*, game 1 of 2 that day\..*2\. exd5 Qxd5 3\. Qg4$/);
  expect((await ask({ show: { ...show, which: 1 } })).board).toMatchObject({ gameId: 1, moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'] });
  expect((await ask({ show: { ...show, which: 3 } })).board).toBeUndefined();
  // The same number as in what the Coach is told of their games.
  expect(app.coach.briefs.at(-1)!.lately).toEqual([expect.any(String), expect.stringContaining('game 2 of 2 that day'), expect.stringContaining('game 1 of 2 that day')]);
});

it('knows a night’s game by the date the Coach is told, which is the evening’s', async () => {
  const { app, ask, add } = await setUp();
  app.app.db.prepare('DELETE FROM games').run();
  add(QUEEN_GIVEN);
  add(QUEEN_GIVEN);
  add(QUEEN_GIVEN);
  const now = app.clock.now();
  app.clock.advance(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 1).getTime() - now.getTime());
  const night = (days: number) => new Date(app.clock.now().getTime() - days * 86_400_000 - 1_800_000).toISOString();
  const [older, first, second] = app.app.db.prepare('SELECT id FROM games ORDER BY id').all().map(({ id }) => id as number);
  for (const [id, days, more] of [[older, 1, 0], [first, 0, 0], [second, 0, 60_000]] as const) app.app.db.prepare('UPDATE games SET played_at = ? WHERE id = ?').run(new Date(Date.parse(night(days)) + more).toISOString(), id!);
  const evening = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  for (const day of ['Today', evening]) expect((await ask({ show: { day, move: '3. Qg4', which: 1 } })).board).toMatchObject({ gameId: first });
});

it('takes the number of a move alone as the Player’s own, and says how the game went on', async () => {
  const { app, ask } = await setUp();
  expect((await ask({ show: { day: 'Yesterday', move: '2' } })).board).toMatchObject({ moves: ['e2e4', 'd7d5'], gameId: 1 });
  const tool = app.coach.lastBoard!;
  expect((await tool.show({ day: 'Yesterday', move: '2.' })).text).toContain('2. exd5 was played, and then 2… Qxd5 3. Qg4');
  expect((await tool.show({ day: 'Yesterday', move: '9' })).text).toBe("A move 9 of the Player's was played in none of their games of Yesterday.");
});

it('shows an opening from the side the Player has in it, and counts their games in any order of moves', async () => {
  const { app, ask, add } = await setUp();
  for (const moves of ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5', 'e2e4 e7e5 f1c4 b8c6 g1f3 f8c5']) add(moves, 'black', 3);
  const italian = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
  expect((await ask({ show: { opening: italian } })).board?.side).toBe('black');
  expect((await ask({ show: { opening: italian, side: 'white' } })).board?.side).toBe('white');
  expect((await app.coach.lastBoard!.show({ opening: italian })).text).toContain('2 of their games came to this position, 0 of them with White.');
});

it('gives no move to find where the game is over', async () => {
  const { ask } = await setUp();
  expect((await ask({ show: { opening: ['f3', 'e5', 'g4', 'Qh4#'], find: true } })).board).toBeUndefined();
});

it('knows what was played on the board when they ask on', async () => {
  const { app, ask } = await setUp();
  const { arrows } = await ask({ reply: { text: 'This.', arrows: [{ uci: 'd1g4', brush: 'red' }] } }, { board: { startFen: INITIAL_FEN, moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'], side: 'white', title: 'T', gameId: 1 } });
  expect(app.coach.onBoard).toContain('3. Qg4 was played, and then 3… Bxg4');
  expect(arrows).toHaveLength(1);
});

it('ends the search for a move once the Coach has told it, so that its line can be stepped through', async () => {
  const { ask } = await setUp();
  const board = { startFen: INITIAL_FEN, moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'], side: 'white' as const, title: 'T', gameId: 1, find: true as const };
  const told = await ask({ reply: { text: 'It is Nc3.', line: ['Nc3'] } }, { board });
  expect(told.board).toMatchObject({ line: ['b1c3'] });
  expect(told.board).not.toHaveProperty('find');
  // What they played there isn't the answer.
  expect((await ask({ reply: { text: 'You played Qg4.', line: ['Qg4', 'Bxg4'] } }, { board })).board).toMatchObject({ find: true, line: ['d1g4', 'c8g4'] });
});

it('may point in yellow at what the side that waits threatens, but not at a move nobody has', async () => {
  const { ask } = await setUp();
  const { arrows } = await ask({ show: { opening: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'] }, reply: { text: 'White threatens f7, the yellow arrow.', arrows: [{ uci: 'c4f7', brush: 'yellow' }, { uci: 'g5f7', brush: 'red' }, { uci: 'a1a5', brush: 'yellow' }] } });
  expect(arrows).toEqual([{ from: 'c4', to: 'f7', brush: 'yellow' }]);
});

it('may point at what the Player plays in an opening, and at how their games went on', async () => {
  const { ask } = await setUp();
  const { board, arrows } = await ask({ show: { opening: ['e4', 'd5', 'exd5', 'Qxd5'] }, reply: { text: 'You go here.', arrows: [{ uci: 'd1g4', brush: 'red' }], line: ['Qg4', 'Bxg4'] } });
  expect(board?.line).toEqual(['d1g4', 'c8g4']);
  expect(arrows).toEqual([{ from: 'd1', to: 'g4', brush: 'red' }]);
});

it('takes the game whose summary they ask under for the one they mean, and still lists the others', async () => {
  const { app, ask, add } = await setUp();
  add(QUEEN_GIVEN);
  add(QUEEN_GIVEN);
  const show = { day: 'Yesterday', move: '3. Qg4' };
  expect((await ask({ show })).board).toBeUndefined();
  expect((await ask({ show }, { gameId: 2 })).board).toMatchObject({ gameId: 2 });
  const { text } = await app.coach.lastBoard!.show({ ...show, which: 0 });
  expect(text).toContain('3 of their games of Yesterday have that move');
  expect((await ask({ show: { ...show, which: 3 } }, { gameId: 2 })).board).toMatchObject({ gameId: 3 });
});

it('shows how a game stood when it ended, by the number of the move they didn’t make', async () => {
  const { app, ask } = await setUp();
  const { board } = await ask({ show: { day: 'Yesterday', move: '4' } });
  expect(board).toMatchObject({ moves: { length: 6 } });
  await ask({}, { board: board! });
  expect(app.coach.onBoard).toContain('The game ended here.');
  expect((await ask({ show: { day: 'Yesterday', move: '5' } })).board).toBeUndefined();
});

it('puts the board up before the words, and shows each sentence once it is whole', async () => {
  const { ask, heard } = await setUp();
  const { board, text } = await ask({ show: { day: 'Yesterday', move: '3. Qg4' }, reply: { text: 'You gave the queen away. The bishop took it. Look before you move.', line: ['Qg4'] } });
  expect(heard).toEqual(['board 4', 'You gave the queen away.', ' The bishop took it.', ' Look before you move.']);
  expect(text).toBe('You gave the queen away. The bishop took it. Look before you move.');
  expect(board).toHaveProperty('line');
});

it('waits with the board where the Coach looks at two positions, until it says which one it talks about', async () => {
  const { app, ask, heard } = await setUp();
  const [first, second] = [{ day: 'Yesterday', move: '3. Qg4' }, { day: 'Yesterday', move: '2. exd5' }];
  await ask({ show: [first, second, first] });
  expect(heard).toEqual(['board 4', 'Look at this.']);
  await ask({ show: [first, second] });
  expect(heard).toEqual(['board 2', 'Look at this.']);
  // One alone is up long before the words.
  const { sources } = app.coach.lastBoard as unknown as { sources: BoardSources };
  const up: number[] = [];
  const alone = new BoardTool({ ...sources, onShown: ({ moves }) => void up.push(moves.length) });
  await alone.show(first);
  await expect.poll(() => up).toEqual([4]);
  alone.putUp();
  expect(up).toEqual([4]);
});

it('shows no sentence of an answer that may give the move to find away', async () => {
  const { ask, heard } = await setUp();
  await ask({ show: { day: 'Yesterday', move: '3. Qg4', find: true }, reply: { text: 'Look at the queen. Then play Nc3 here. It wins time.' } });
  expect(heard).toEqual(['board 4', 'What would you play here?']);
});

it('stops an answer before the sentence that names a move of no game', async () => {
  const { ask, heard } = await setUp();
  await expect(ask({ reply: { text: 'You lost a queen. It was 21. Bg5 that did it. Look twice.' } })).rejects.toThrow('The Coach named 21. Bg5, a move it saw in none of your games, so the rest of its answer isn’t shown.');
  expect(heard).toEqual(['You lost a queen.']);
});
