// Won games that got away: which count, where they go on from, and when the Player has won one since.
import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine, type Side } from '@chess-coach/shared/chess';
import { letGo } from '../src/let-go.ts';
import { client, instance } from './helpers.ts';

/** The Player is a queen up from their fourth move on. */
const MOVES = ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5', 'b8c6', 'g1f3', 'd7d6', 'g5g3', 'g8f6'];

async function setUp() {
  const app = await instance({ seed: 'empty' });
  const { db } = app.app;
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  let n = 0;
  /** `turns`: the Player's winning chances before each of their moves, from -1 to 1. */
  const play = (turns: Record<number, number>, { result = '0-1', ended = -500, termination = 'Normal' } = {}) => {
    n++;
    const { lastInsertRowid } = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, ?, ?, ?, 'Us', ?, 'white', ?, '', ?, '2025-12-31')`)
      .run(`g${n}`, `[Site "https://lichess.org/x"]\n[TimeControl "600+0"]\n[Termination "${termination}"]\n\n1. e4 *`, INITIAL_FEN, MOVES.join(' '), `Them ${n}`, result, `2025-12-${10 + n}T10:00:00Z`);
    db.prepare("INSERT INTO game_turns (game_id, turns, ideas, ended) VALUES (?, ?, '[]', ?)").run(lastInsertRowid, JSON.stringify(Object.entries(turns).map(([ply, before]) => [Number(ply), before, 0, 0])), ended);
    return Number(lastInsertRowid);
  };
  const c = await client(app);
  let games = 0;
  const from = (moves: string[], result: '1-0' | '0-1', playerSide: Side = 'white') => c.request('games.saveEngineGame', { game: {
    clientId: `game-${++games}-abc`, playerSide, strength: 1000, startFen: playLine(INITIAL_FEN, moves).at(-1)!.fenAfter, moves: ['d2d3'],
    result, termination: 'resignation', startedAt: '2026-01-01T10:00:00Z', finishedAt: '2026-01-01T10:10:00Z',
  } });
  return { db, play, from, c };
}

it('starts from the last move that still had the win', async () => {
  const { play, c } = await setUp();
  const id = play({ 1: 0, 7: 0.8, 9: 0.75 });
  expect(await c.request('play.letGo', {})).toEqual({
    games: [{ gameId: id, opponent: 'Them 1', at: '2025-12-11T10:00:00Z', side: 'white', ply: 9, move: '5. Qg3', startFen: INITIAL_FEN, moves: MOVES.slice(0, 8) }],
    all: 1, of: 1, won: 0,
  });
  expect((await c.request('play.letGo', { gameId: id + 1 })).games).toEqual([]);
  play({ 3: 0.8, 7: 0.8, 9: 0.5 });
  expect((await c.request('play.letGo', {})).games[0]).toMatchObject({ ply: 7 });
});

it('leaves out what no move let go', async () => {
  const { db, play } = await setUp();
  play({ 9: 0.6 });
  // Winning for one move that they never saw, with nothing more on the board.
  play({ 3: 0.8, 5: 0.8 });
  play({ 9: 0.8 }, { result: '1-0', ended: 500 });
  // Resigned, or left, while still winning.
  play({ 9: 0.8 }, { ended: 500 });
  play({ 9: 0.8 }, { termination: 'Time forfeit', ended: 500 });
  play({ 9: 0.8 }, { result: '1/2-1/2', termination: 'Game drawn by timeout vs insufficient material', ended: 500 });
  expect(letGo(db)).toEqual({ games: [], all: 0, of: 6, won: 0 });
  // A draw from there got away, however it stood at the end.
  play({ 9: 0.8 }, { result: '1/2-1/2', ended: 500 });
  expect(letGo(db)).toMatchObject({ games: [{ ply: 9 }], all: 1 });
});

it('offers those not tried yet first, and one won since no more', async () => {
  const { db, play, from } = await setUp();
  const old = play({ 7: 0.8 });
  const newest = play({ 9: 0.8 });
  const order = () => letGo(db).games.map((g) => g.gameId);
  expect(order()).toEqual([newest, old]);
  // Won with the other side: that game is still theirs to win.
  await from(MOVES.slice(0, 8), '0-1', 'black');
  expect(order()).toEqual([newest, old]);
  await from(MOVES.slice(0, 8), '0-1');
  expect(order()).toEqual([old, newest]);
  await from(MOVES.slice(0, 8), '1-0');
  await from(MOVES.slice(0, 8), '0-1');
  expect(letGo(db)).toMatchObject({ games: [{ gameId: old }], all: 2, won: 1 });
});
