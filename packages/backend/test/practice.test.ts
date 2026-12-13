import { expect, it, vi } from 'vitest';
import { PRACTICE_TOPICS } from '@chess-coach/shared/practice';
import { SEED_GAME_PGN } from '../src/verify/seed.ts';
import { client, instance } from './helpers.ts';

it('builds a plan from saved grades and gives only the first matching later moment a cue', async () => {
  const app = await instance();
  const c = await client(app);
  const plan = () => c.request('profile.practice', {});
  expect(await plan()).toBeNull();
  await c.request('review.start', { gameId: 1 });
  const { desktopEngine, temptingMoves } = app.app.context;
  const analyses = vi.spyOn(desktopEngine, 'analyse');
  const guesses = vi.spyOn(temptingMoves, 'suggest');
  const n = app.coach.briefs.length;
  const first = await plan();
  expect(first).toMatchObject({ topic: 'capture', decisions: 8, misses: 2, gamesWithMisses: 1, example: { ply: 21 } });
  expect(analyses).not.toHaveBeenCalled();
  expect(guesses).not.toHaveBeenCalled();
  expect(app.coach.briefs).toHaveLength(n);
  expect(app.coach.briefs.every((b) => !b.practiceCue)).toBe(true);

  await c.request('profile.update', { levelFromGames: true });
  const { game } = await c.request('games.importPgn', {
    pgn: SEED_GAME_PGN.replace('Rated Classical', 'Rated Blitz').replace('24. Bxc5 Qxd1 ', ''), playerSide: 'white',
  });
  const later = await c.request('review.start', { gameId: game.id });
  const calls = app.coach.briefs.slice(n);
  expect(guesses.mock.calls[0]?.[0].rating).toBe(1456);
  expect(guesses.mock.calls.map(([, compare]) => compare)).toEqual(later.moments.map((_, i) => i !== 0));
  expect(calls).toHaveLength(later.moments.length + 1);
  expect(calls.filter((b) => b.practiceCue)).toMatchObject([{
    job: 'review-moment', practiceCue: PRACTICE_TOPICS.capture.cue, move: { san: 'Bxf7+' },
  }]);
  expect(await plan()).toMatchObject({ gamesWithMisses: 2 });
  await c.request('games.delete', { gameId: game.id });
  expect(await plan()).toEqual(first);
  await c.request('games.setSide', { gameId: 1, playerSide: 'black', dropReview: true });
  expect(await plan()).toBeNull();
  const sample = await c.request('games.importSample', {});
  await c.request('review.start', { gameId: sample.game.id });
  expect(await plan()).toBeNull();
});
