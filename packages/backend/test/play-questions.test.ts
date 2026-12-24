import { expect, it } from 'vitest';
import { lookIdle } from '../src/play-questions.ts';
import { scanIdle } from '../src/second-chances.ts';
import { client, instance, rows } from './helpers.ts';

/** An instance with 12 rated games of the linked Player, each day one, White and Black in turn: with `long`, the Black ones go past move 40. */
async function withGames(long = false) {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  const lines = ['1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7', '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nf6 5. Qb3 Nd4 6. Bxf7+ Ke7'];
  for (let i = 0; i < 12; i++) {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    // Two plies differ, so no game counts as a copy of another.
    const tail = ['a3 a6', 'h3 h6', 'a4 g5', 'h4 h5', 'd3 b6', 'f3 b5'][i >> 1];
    // Knights going round, with a pawn move halfway so that nothing repeats five times.
    const round = ['Nc6', 'Na5', 'Nc4', 'Nd6', 'Nf5', 'Nd4'];
    const more = long && i % 2 ? Array.from({ length: 36 }, (_, m) => `${m === 17 ? 'g3' : m % 2 === Number(m > 17) ? 'Nc3' : 'Nb1'} ${round[m % 6]}`).join(' ') : '';
    const pgn = `[White "${white}"]\n[Black "${black}"]\n[Result "${i % 4 < 2 ? '1-0' : '0-1'}"]\n[UTCDate "2026.01.${String(i + 1).padStart(2, '0')}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef${String(i).padStart(2, '0')}"]\n\n${lines[i % 2]} 7. ${tail} ${more} ${i % 4 < 2 ? '1-0' : '0-1'}`;
    await c.request('games.importPgn', { pgn });
  }
  return { app, c };
}

it('counts an answer from the games the Player has now, and keeps none', async () => {
  const { app, c } = await withGames(true);
  const first = await c.request('play.answer', { topic: 'long-games' });
  expect(first).toMatchObject({ looking: null, again: null, answer: { verdict: 'unsure' } });
  expect(first.answer.because[0]).toContain('(6 games)');
  // A deleted game no longer counts, with nothing to clean up.
  await c.request('games.delete', { gameId: rows<{ id: number }>(app, "SELECT id FROM games WHERE player_side = 'black' LIMIT 1")[0]!.id });
  expect((await c.request('play.answer', { topic: 'long-games' })).answer.because[0]).toContain('(5 games)');
  expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
  await expect(c.request('play.answer', { topic: 'black' as 'taken' })).rejects.toThrow('Pick a question from the list.');
});

it('leaves out the sample game and Engine Games', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'sample'").run();
  expect((await c.request('play.answer', { topic: 'long-games' })).answer.verdict).toBe('few');
  expect((await c.request('play.answer', { topic: 'taken' })).looking).toBeNull();
});

it('has the Engine look through the games only when a question needs their moves, and never the same game twice', async () => {
  const { app, c } = await withGames();
  await c.request('play.answer', { topic: 'long-games' });
  await lookIdle(app.app.context);
  expect(rows(app, 'SELECT * FROM game_turns')).toHaveLength(0);
  expect((await c.request('play.answer', { topic: 'taken' })).looking).toEqual({ done: 0, total: 12 });
  await lookIdle(app.app.context);
  expect(rows(app, 'SELECT * FROM game_turns')).toHaveLength(12);
  expect((await c.request('play.answer', { topic: 'taken' })).looking).toBeNull();
  // Second chances looks through the newest games itself and keeps the same counts.
  const before = rows(app, 'SELECT * FROM game_turns ORDER BY game_id');
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(rows(app, 'SELECT * FROM game_turns ORDER BY game_id')).toEqual(before);
});

it('counts a game again from the other side when the Player says they were the other side', async () => {
  const { app, c } = await withGames();
  app.app.db.prepare('UPDATE profile SET rating_username = NULL, rating_site = NULL').run();
  await c.request('play.answer', { topic: 'taken' });
  await lookIdle(app.app.context);
  const { id } = rows<{ id: number }>(app, "SELECT id FROM games WHERE player_side = 'white' LIMIT 1")[0]!;
  const turns = () => rows<{ turns: string }>(app, 'SELECT turns FROM game_turns WHERE game_id = ?', id)[0]?.turns;
  const asWhite = turns();
  await c.request('games.setSide', { gameId: id, playerSide: 'black' });
  expect(turns()).toBeUndefined();
  await c.request('play.answer', { topic: 'taken' });
  await lookIdle(app.app.context);
  expect(turns()).toBeDefined();
  expect(turns()).not.toBe(asWhite);
});
