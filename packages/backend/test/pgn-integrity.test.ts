import { expect, it } from 'vitest';
import { client, instance, rows } from './helpers.ts';

it.each(['lichess', 'chesscom'] as const)('recognises a %s game via its site id in either import order, preserving its saved id', async (site) => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('games.importUser', { site, username: 'CoachVerify' });
  const saved = rows<{ id: number; pgn: string; player_side: 'white' | 'black' }>(app, 'SELECT id, pgn, player_side FROM games ORDER BY id LIMIT 1')[0]!;
  const pgn = saved.pgn.replace('1. e4', '1. e4 {Imported twice}');
  expect(await c.request('games.importPgn', { pgn })).toMatchObject({ duplicate: true, game: { id: saved.id, source: site } });
  expect(rows(app, 'SELECT id FROM games')).toHaveLength(3);

  const reverse = await instance({ seed: 'empty' });
  const d = await client(reverse);
  const first = await d.request('games.importPgn', { pgn, playerSide: saved.player_side });
  expect(await d.request('games.importUser', { site, username: 'CoachVerify' })).toMatchObject({ imported: 2, duplicates: 1 });
  expect(await d.request('games.get', { gameId: first.game.id })).toMatchObject({ source: site, pgn });
  expect(await d.request('games.importPgn', { pgn })).toMatchObject({ duplicate: true, game: { id: first.game.id } });
  expect(rows(reverse, 'SELECT id FROM games')).toHaveLength(3);
});

it('counts the same game once, and another game with the same moves as its own', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const pgn = (white: string, black: string, result: string, more = '') => `[White "${white}"]\n[Black "${black}"]\n${more}\n1. d4 d5 2. c4 e6 ${result}`;
  const paste = (text: string) => c.request('games.importPgn', { pgn: text, playerSide: 'white' });
  const { game } = await paste(pgn('Alex', 'Sam', '1-0', '[Date "2026.01.02"]\n'));
  // Told less, or with a comment: still that game.
  expect(await paste(pgn('Alex', 'Sam', '1-0'))).toMatchObject({ duplicate: true, game: { id: game.id } });
  expect(await paste('1. d4 {Queen’s Gambit} d5 2. c4 e6 1-0')).toMatchObject({ duplicate: true, game: { id: game.id } });
  // Another opponent, another day or another result: another game, and the first stays as it was.
  expect(await paste(pgn('Alex', 'Kim', '1-0'))).toMatchObject({ duplicate: false });
  expect(await paste(pgn('Alex', 'Sam', '1-0', '[Date "2026.01.03"]\n'))).toMatchObject({ duplicate: false });
  expect(await paste(pgn('Alex', 'Sam', '0-1', '[Date "2026.01.02"]\n'))).toMatchObject({ duplicate: false });
  expect(rows<{ result: string }>(app, 'SELECT result FROM games ORDER BY id').map((g) => g.result)).toEqual(['1-0', '1-0', '1-0', '0-1']);
});
