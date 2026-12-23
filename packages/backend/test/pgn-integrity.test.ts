import { expect, it } from 'vitest';
import type { PgnResolution } from '@chess-coach/shared/protocol';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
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

it('repairs a wrong legacy winner in place only on confirmation, keeping grades and invalidating stale explanations', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const pgn = '[White "A"]\n[Result "0-1"]\n\n1. f3 e5 {Keep my comment} 2. g4 Qh4# 0-1';
  const { game } = await c.request('games.importPgn', { pgn, playerSide: 'white' });
  const gameId = game.id;
  const review = await c.request('review.start', { gameId });
  const counts = rows(app, 'SELECT * FROM grade_counts ORDER BY grade');
  expect(counts.length).toBeGreaterThan(0);
  // A record from a previous build, with a decisive board and the opposite winner.
  app.app.db.prepare("UPDATE games SET result='1-0', pgn=? WHERE id=?").run(pgn.replaceAll('0-1', '1-0'), gameId);
  const pending = await c.request('games.importPgn', { pgn });
  expect(pending.conflict).toMatchObject({ canCorrect: true, result: '0-1' });
  expect((await c.request('games.get', { gameId })).result).toBe('1-0');
  const resolution: PgnResolution = { gameId, action: 'correct', previousResult: '1-0' };
  expect(await c.request('games.importPgn', { pgn, resolution })).toMatchObject({ corrected: true, game: { id: gameId, result: '0-1', hasReview: true } });
  const corrected = await c.request('games.get', { gameId });
  expect(corrected.pgn).toContain('Keep my comment');
  expect(parseSinglePgn(corrected.pgn).result).toBe('0-1');
  const saved = (await c.request('review.get', { gameId })).review!;
  expect(saved).toMatchObject({ overview: null, result: '0-1', commentaryPending: true });
  expect(saved.moves).toEqual(review.moves);
  expect(rows(app, 'SELECT * FROM grade_counts ORDER BY grade')).toEqual(counts);
  await expect(c.request('games.importPgn', { pgn, resolution })).rejects.toMatchObject({ code: 'needs-confirm' });
});
