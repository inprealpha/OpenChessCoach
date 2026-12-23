import { expect, it, vi } from 'vitest';
import { SEED_GAME_PGN } from '../src/verify/seed.ts';
import { client, instance, rows } from './helpers.ts';

it('judges a reply from the saved Review, not the game continuation or Maia’s ranking', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('profile.update', { levelFromGames: true });
  const { game } = await c.request('games.importPgn', {
    pgn: SEED_GAME_PGN.replace('Rated Classical', 'Rated Blitz'), playerSide: 'white',
  });
  const gameId = game.id;
  const review = await c.request('review.start', { gameId });
  const calls = rows(app, 'SELECT job FROM coach_calls');
  const { temptingMoves, desktopEngine } = app.app.context;
  const predict = vi.spyOn(temptingMoves, 'suggestMaia');
  const search = vi.spyOn(desktopEngine, 'analyse');
  const check = (ply: number, uci: string) => c.request('review.reply', { gameId, ply, uci });
  await expect(check(1, 'e7e5')).rejects.toMatchObject({ code: 'bad-request' });
  await expect(check(21, 'a7a6')).rejects.toMatchObject({ code: 'bad-request' });
  expect(predict).not.toHaveBeenCalled();

  // 11. Bxf7+: Maia favours the king, the Engine the rook. The third reply is quiet.
  predict.mockResolvedValueOnce({ moves: ['g8f7', 'f8f7'] });
  const result = await check(21, 'g8h8');
  expect(predict).toHaveBeenCalledWith(expect.objectContaining({
    rating: 1645, opponentRating: 1456, count: 2, moves: review.moves.slice(0, 21).map((m) => m.uci),
  }));
  expect(result).toMatchObject({
    maiaFirst: 'g8f7',
    comparisonSource: 'maia',
    replies: [
      { san: 'Rxf7', grade: 'Best' },
      { san: 'Kxf7', grade: 'Mistake' },
      { san: 'Kh8', grade: 'Blunder' },
    ],
  });
  expect(search).not.toHaveBeenCalled();
  predict.mockResolvedValueOnce({ moves: ['f8f7', 'g8h8'] });
  const agree = await check(21, 'f8f7');
  expect(agree.replies.map((m) => m.san)).toEqual(['Rxf7', 'Kh8']);
  expect(agree).toMatchObject({ maiaFirst: 'f8f7', comparisonSource: 'maia' });

  // No Maia: the second Engine line instead. A move outside the saved lines costs one search.
  const other = await check(23, 'a7a6');
  expect(other.maiaFirst).toBeNull();
  expect(other.comparisonSource).toBe('engine');
  expect(other.replies.map((m) => m.san)).toEqual(['Qd5', 'Be7', 'a6']);
  expect(search).toHaveBeenCalledTimes(1);
  expect(search.mock.calls[0]?.[1]).toBe(1);
  expect(rows(app, 'SELECT job FROM coach_calls')).toEqual(calls);
  expect((await c.request('review.get', { gameId })).review).toEqual(review);
});
