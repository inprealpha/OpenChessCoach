import { expect, it, vi } from 'vitest';
import { INITIAL_FEN, playLine, positionKey } from '@chess-coach/shared/chess';
import type { SecondChance } from '@chess-coach/shared/protocol';
import { NEW_PER_DAY } from '@chess-coach/shared/second-chance';
import { scanIdle } from '../src/second-chances.ts';
import { client, instance, rows } from './helpers.ts';

const DAY = 86_400_000;
const fenOf = (c: SecondChance) => playLine(c.startFen, c.moves).at(-1)?.fenAfter ?? c.startFen;

/** An instance whose Player has the seeded game as their own, looked through. */
async function scanned() {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  return { app, c, db: app.app.db };
}

it('finds the Player\'s Mistakes and Blunders with the Engine alone, and gives nothing away', async () => {
  const { app, c } = await scanned();
  const next = await c.request('chances.next', {});
  expect(rows(app, 'SELECT ply FROM second_chances ORDER BY ply').map((r) => r.ply)).toEqual([21, 23]);
  expect(next).toMatchObject({ due: 0, fresh: 2, newToday: 0, fixed: 0, backIn: null, rate: null, scan: { done: 1, total: 1, running: false } });
  expect(next.chance).toMatchObject({ gameId: 1, playerSide: 'white', games: 1, tried: 0 });
  expect(next.chance!.moves).toHaveLength(next.chance!.ply - 1);
  expect(positionKey(fenOf(next.chance!))).toBe(next.chance!.position);
  // Nothing in the message names the game's move or a better one.
  expect(Object.keys(next.chance!).sort()).toEqual(['date', 'gameId', 'games', 'moves', 'opening', 'opponent', 'playerSide', 'ply', 'position', 'startFen', 'tried']);
  expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
  expect(rows(app, 'SELECT * FROM reviews')).toEqual([]);
});

it('refuses the game\'s own move, keeps the answer back, then says what the game and the Engine did', async () => {
  const { c } = await scanned();
  const { chance } = await c.request('chances.next', {});
  const game = await c.request('games.get', { gameId: 1 });
  const again = await c.request('chances.answer', { position: chance!.position, uci: game.moves[chance!.ply - 1]! });
  expect(again).toMatchObject({ sound: false, repeated: true, solution: null });
  expect(again.move!.candidates).toEqual([]);
  expect(playLine(again.move!.fenAfter, again.replies)).toHaveLength(again.replies.length);
  const shown = await c.request('chances.answer', { position: chance!.position, uci: null });
  expect(shown).toMatchObject({ move: null, sound: false, solution: { fixed: false, game: { move: { uci: game.moves[chance!.ply - 1] } } } });
  const best = await c.request('chances.answer', { position: chance!.position, uci: shown.solution!.best[0]! });
  expect(best).toMatchObject({ sound: true, repeated: false });
  // Found only after a miss: it comes back tomorrow all the same.
  expect(shown.solution!.backIn).toBe(1);
  expect(best.solution!.backIn).toBe(1);
});

it('brings a position back on later days until it is found at once three times', async () => {
  const { app, c } = await scanned();
  const { chance } = await c.request('chances.next', {});
  const { position } = chance!;
  await c.request('chances.answer', { position, uci: null });
  expect((await c.request('chances.next', {})).chance!.position).not.toBe(position);
  const best = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position)[0]!.data).candidates[0].uci;
  for (const [days, fixed, backIn] of [[1, false, 3], [3, false, 10], [10, true, null]] as const) {
    app.clock.advance(days * DAY);
    const back = await c.request('chances.next', {});
    expect(back.chance).toMatchObject({ position });
    expect(back.due).toBe(1);
    expect((await c.request('chances.answer', { position, uci: best })).solution).toMatchObject({ fixed, backIn });
  }
  app.clock.advance(400 * DAY);
  expect(await c.request('chances.next', {})).toMatchObject({ due: 0, fixed: 1, fresh: 1 });
});

it('counts one position from two games once, and offers it first', async () => {
  const { app, c } = await scanned();
  // The same mistakes again in a game that ended sooner.
  const { moves } = await c.request('games.get', { gameId: 1 });
  const shorter = `[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n\n${playLine(INITIAL_FEN, moves.slice(0, 30)).map((m) => m.san).join(' ')} 1-0`;
  await c.request('games.importPgn', { pgn: shorter, playerSide: 'white' });
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(await c.request('chances.next', {})).toMatchObject({ fresh: 2, chance: { games: 2 } });
});

it('leaves out positions almost nobody at the Player\'s rating solves, and ranks the rest by worth', async () => {
  const { app, c, db } = await scanned();
  db.prepare('UPDATE second_chances SET reach = 0.05 WHERE ply = 21').run();
  db.prepare('UPDATE second_chances SET reach = 0.6 WHERE ply = 23').run();
  expect(await c.request('chances.next', { more: true })).toMatchObject({ fresh: 1, chance: { ply: 23 } });
  db.prepare('UPDATE second_chances SET reach = 0.9, win_loss = 0.3 WHERE ply = 21').run();
  db.prepare('UPDATE second_chances SET reach = 0.2, win_loss = 0.6 WHERE ply = 23').run();
  expect(await c.request('chances.next', {})).toMatchObject({ chance: { ply: 21 } });
  expect(rows(app, 'SELECT * FROM chance_tries')).toEqual([]);
});

it('stops at the day\'s share of new positions unless the Player asks for more, and starts again the next day', async () => {
  const { app, c, db } = await scanned();
  const add = db.prepare('INSERT INTO second_chances SELECT game_id, ?, ?, win_loss, reach, data FROM second_chances WHERE ply = 21');
  for (let i = 0; i < NEW_PER_DAY; i++) add.run(100 + i, `made up ${i}`);
  for (let i = 0; i < NEW_PER_DAY; i++) await c.request('chances.answer', { position: `made up ${i}`, uci: null });
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, newToday: NEW_PER_DAY, fresh: 2, due: 0 });
  expect((await c.request('chances.next', { more: true })).chance).not.toBeNull();
  app.clock.advance(DAY);
  expect(await c.request('chances.next', {})).toMatchObject({ newToday: 0, due: NEW_PER_DAY, chance: { tried: 1 } });
});

it('leaves out the sample game and other people\'s games', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'sample' WHERE id = 1").run();
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, scan: { total: 0, running: false } });
});

it('forgets a game\'s mistakes when it is deleted or the Player turns out to be the other side', async () => {
  const { app, c } = await scanned();
  const { position } = (await c.request('chances.next', {})).chance!;
  await c.request('games.setSide', { gameId: 1, playerSide: 'black' });
  await expect(c.request('chances.answer', { position, uci: null })).rejects.toThrow('no longer');
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(rows<{ ply: number }>(app, 'SELECT ply FROM second_chances').every((r) => r.ply % 2 === 0)).toBe(true);
  await c.request('games.delete', { gameId: 1 });
  expect(rows(app, 'SELECT * FROM second_chances')).toEqual([]);
  expect(rows(app, 'SELECT * FROM game_scans')).toEqual([]);
});

it('uses Maia-3 on this desktop only, never the web, to judge what is within reach', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const { temptingMoves } = app.app.context;
  const remote = vi.spyOn(temptingMoves, 'suggest');
  vi.spyOn(temptingMoves, 'suggestMaia').mockResolvedValue({ moves: ['c1g5'], probabilities: new Map([['c1g5', 1]]) } as never);
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(remote).not.toHaveBeenCalled();
  expect(rows<{ reach: number }>(app, 'SELECT reach FROM second_chances').every((r) => r.reach === 0)).toBe(true);
});
