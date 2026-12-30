import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { gamesNamed } from '../src/games-named.ts';
import { latelyLines } from '../src/lately.ts';
import { ownRow } from '../src/player-picture.ts';
import { client, instance } from './helpers.ts';

type App = Awaited<ReturnType<typeof instance>>;
const SCHOLAR = 'e2e4 e7e5 d1h5 g7g6 h5e5 d8e7';
const LONG = `${'g1f3 g8f6 f3g1 f6g8 '.repeat(6)}e2e4 e7e5`;
const QUIET = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6';

/** A game the Player lost as White, with the move whose quick look says it was a mistake. */
function add({ app: { db } }: App, moves: string, day: number, wrong: number): number {
  const id = Number(db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('imported', 'pgn', ?, '1. e4 *', ?, ?, 'a', 'b', 'white', '0-1', 'Open Game', ?, '2026-01-01')`).run(`${day}`, INITIAL_FEN, moves, `2026-01-${String(day).padStart(2, '0')}T12:00:00.000Z`).lastInsertRowid);
  db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(id, JSON.stringify([[wrong, 0, 0.6, 0]]));
  return id;
}

it('finds the game of a move that only one can be meant by, however it is written', async () => {
  const app = await instance({ seed: 'empty' });
  const { context } = app.app;
  const [older, newer] = [add(app, SCHOLAR, 1, 5), add(app, QUIET, 2, 5)];
  const named = (answer: string, told = latelyLines(context)) => gamesNamed(context, answer, told);
  expect(named('You gave the queen away with 3. Qxe5+?? on Thursday, and with 3.Bc4 nothing.')).toEqual([
    { text: '3. Qxe5+??', gameId: older, ply: 5 }, { text: '3.Bc4', gameId: newer, ply: 5 },
  ]);
  expect(named('Then 2... g6, or 2… Nc6.').map((g) => g.gameId)).toEqual([older, newer]);
  // Both games had it, one of them is told with other moves, and one move was never played.
  expect(named('It began with 1. e4 and 3. Nc3, for 12.5 points.')).toEqual([]);

  // A second game with the same move: which one is meant only what the Coach was told can say.
  const again = add(app, SCHOLAR, 3, 3);
  expect(named('You played 2. Qh5.')).toEqual([{ text: '2. Qh5', gameId: again, ply: 3 }]);
  expect(named('You played 2. Qh5.', [...latelyLines(context), 'They go wrong in one position, last with 2. Qh5.'])).toEqual([]);
  expect(gamesNamed(context, 'You played 2. Qh5.', latelyLines(context), ['Last time: 2. Qh5.'])).toEqual([]);
  expect(named('You played 2. Qh5.', [])).toEqual([]);
});

it('still finds the game when the Coach comes back to a move it spoke of before', async () => {
  const app = await instance({ seed: 'empty' });
  add(app, LONG, 1, 1);
  const newer = add(app, LONG, 2, 25);
  const { context } = app.app;
  const told = latelyLines(context);
  expect(gamesNamed(context, 'Again: 13. e4.', told, ['Yesterday you played 13. e4.'])).toEqual([{ text: '13. e4', gameId: newer, ply: 25 }]);
});

it('goes out with an answer about the Player', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const id = add(app, SCHOLAR, 1, 5);
  app.coach.script({ kind: 'reply', reply: { text: 'Look at 3. Qxe5+ again.', arrows: [], highlights: [] } });
  const reply = await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What went wrong?' });
  expect(reply.games).toEqual([{ text: '3. Qxe5+', gameId: id, ply: 5 }]);
});

it('takes a move of the game they ask about for that game’s, unless the Coach was told of it in another', async () => {
  const app = await instance({ seed: 'empty' });
  const { context } = app.app;
  const older = add(app, SCHOLAR, 1, 5);
  add(app, SCHOLAR, 2, 5);
  const named = (text: string, told: string[] = []) => gamesNamed(context, text, told, ['Before: 2. Qh5.'], ownRow(context.db, older));
  expect(named('You played 2. Qh5.')).toEqual([{ text: '2. Qh5', gameId: older, ply: 3 }]);
  expect(named('You played 3. Qxe5+.', latelyLines(context))).not.toEqual([{ text: '3. Qxe5+', gameId: older, ply: 5 }]);
  context.db.prepare("UPDATE games SET source = 'engine' WHERE id = ?").run(older);
  expect(named('You played 2. Qh5.')).toMatchObject([{ gameId: older }]);
});
