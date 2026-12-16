import { expect, it, vi } from 'vitest';
import { SEED_GAME_PGN } from '../src/verify/seed.ts';
import { client, instance, rows } from './helpers.ts';

it('compares only the Player’s decisions at a known rating and separates agreement from quality', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('profile.update', { levelFromGames: true });
  const { game } = await c.request('games.importPgn', {
    pgn: SEED_GAME_PGN.replace('Rated Classical', 'Rated Blitz'), playerSide: 'white',
  });
  const gameId = game.id;
  const compare = () => c.request('review.compare', { gameId });
  expect(await compare()).toEqual({ unavailable: 'review' });
  const review = await c.request('review.start', { gameId });
  const calls = rows(app, 'SELECT job FROM coach_calls');
  const predict = vi.spyOn(app.app.context.temptingMoves, 'suggestMaia');
  expect(await compare()).toEqual({ unavailable: 'maia' });
  predict.mockClear();
  predict.mockImplementation(async () => {
    const m = review.moves[2 * (predict.mock.calls.length - 1)]!;
    const first = m.ply === 21 ? m.candidates[0]!.uci : m.uci;
    return { moves: [first], probabilities: new Map([[m.uci, 0.1], [first, 0.6]]) };
  });
  const result = await compare();
  expect(predict).toHaveBeenCalledTimes(24);
  expect(predict.mock.calls[10]![0]).toMatchObject({
    startFen: review.moves[13]!.fenBefore, moves: review.moves.slice(13, 20).map((move) => move.uci), rating: 1456, opponentRating: 1645,
  });
  expect(result).toMatchObject({ eligible: 24, matched: 23, weaknesses: [21], strengths: [] });
  if ('unavailable' in result) throw new Error(result.unavailable);
  expect(result.positions[10]).toMatchObject({
    played: { san: 'Bxf7+', probability: 0.1 }, predicted: { grade: 'Best', probability: 0.6 },
  });
  expect(rows(app, 'SELECT job FROM coach_calls')).toEqual(calls);
  expect((await c.request('review.get', { gameId })).review).toEqual(review);
});

it('never substitutes a default comparison rating', async () => {
  const app = await instance();
  const c = await client(app);
  await c.request('review.start', { gameId: 1 });
  const predict = vi.spyOn(app.app.context.temptingMoves, 'suggestMaia');
  expect(await c.request('review.compare', { gameId: 1 })).toEqual({ unavailable: 'rating' });
  expect(predict).not.toHaveBeenCalled();
});

it('credits Black for avoiding a predicted mistake even if the two recaptures look alike', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('profile.update', { levelFromGames: true });
  const { game } = await c.request('games.importPgn', {
    pgn: SEED_GAME_PGN.replace('Rated Classical', 'Rated Blitz'), playerSide: 'black',
  });
  const gameId = game.id;
  const review = await c.request('review.start', { gameId });
  const predict = vi.spyOn(app.app.context.temptingMoves, 'suggestMaia');
  predict.mockImplementation(async ({ startFen, moves }) => {
    const start = review.moves.findIndex((m) => m.fenBefore === startFen);
    const m = review.moves[start + moves.length]!;
    const first = m.ply === 22 ? 'g8f7' : m.uci;
    return { moves: [first], probabilities: new Map([[m.uci, 0.2], [first, 0.7]]) };
  });
  expect(await c.request('review.compare', { gameId })).toMatchObject({ maiaBlitzRating: 1645, strengths: [22] });
});
