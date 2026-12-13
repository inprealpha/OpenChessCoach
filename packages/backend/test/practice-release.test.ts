import { expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@chess-coach/shared/practice';
import type { CoachClient } from '../src/client.ts';
import { client, instance } from './helpers.ts';

// Two cuts of the seed game. Starting late keeps each real Engine run short.
const beforeCapture = 'r1bq1rk1/ppp2ppp/2n5/3p4/1bBPN3/P4N2/1P3PPP/R1BQ1RK1 b - - 0 10';
const inCheck = 'r1bq1rk1/ppp2Bpp/2n5/8/1b1Pp3/P4N2/1P3PPP/R1BQ1RK1 b - - 0 11';

async function review(c: CoachClient, date: string, line: string, playerSide: 'white' | 'black', fen?: string) {
  const setup = fen ? `\n[SetUp "1"]\n[FEN "${fen}"]` : '';
  const pgn = `[White "A"]\n[Black "B"]\n[UTCDate "${date}"]\n[Result "1/2-1/2"]${setup}\n\n${line} 1/2-1/2`;
  const { game, duplicate } = await c.request('games.importPgn', { pgn, playerSide });
  expect(duplicate).toBe(false);
  return c.request('review.start', { gameId: game.id });
}

it('counts check at the starting position, skips a forced escape and cues the next matching decision', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const miss = await review(c, '2026.01.01', '11... Kh8', 'black', inCheck);
  const expected = { topic: 'check', decisions: 1, misses: 1, games: 1, cleanSince: 0, example: { gameId: miss.gameId, ply: 1, san: 'Kh8' } };
  expect(await c.request('profile.practice', {})).toMatchObject(expected);

  const forced = await review(c, '2026.01.02', '1... Kg8', 'black', '7k/8/5K2/8/8/8/8/7R b - - 0 1');
  expect(forced.moves[0]?.candidates).toHaveLength(1);
  expect(await c.request('profile.practice', {})).toMatchObject(expected);

  await review(c, '2026.01.03', '11... Kxf7', 'black', inCheck);
  expect(app.coach.briefs.filter((b) => b.practiceCue)).toMatchObject([{
    job: 'review-moment', practiceCue: PRACTICE_TOPICS.check.cue, move: { san: 'Kxf7' },
  }]);
  expect(await c.request('profile.practice', {})).toMatchObject({ topic: 'check', decisions: 2, misses: 2, gamesWithMisses: 2 });
});

it('backfilling old games cannot retire a current focus, but two newer relevant games can', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const plan = () => c.request('profile.practice', {});
  const miss = await review(c, '2026.02.01', '10... dxe4 11. Bxf7+', 'white', beforeCapture);
  expect(await plan()).toMatchObject({ topic: 'capture', decisions: 1, misses: 1 });
  // A prior game with the same error is reviewed later. The Coach cannot use the future miss.
  const backfill = await review(c, '2011.01.01', '10... dxe4 11. Bxf7+ Rxf7', 'white', beforeCapture);
  expect(backfill.moments.map((m) => m.san)).toContain('Bxf7+');
  expect(app.coach.briefs.some((b) => b.practiceCue)).toBe(false);
  await c.request('games.delete', { gameId: backfill.gameId });
  await review(c, '2012.01.01', '1. e4 d5 2. exd5 Qxd5 3. Nc3', 'white');
  await review(c, '2013.01.01', '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qd8', 'white');
  expect(await plan()).toMatchObject({ decisions: 3, misses: 1, cleanSince: 0, example: { gameId: miss.gameId } });
  await review(c, '2026.02.02', '1. d4 d5', 'white');
  expect(await plan()).toMatchObject({ games: 3, cleanSince: 0 });
  await review(c, '2026.02.03', '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4', 'white');
  expect(await plan()).toMatchObject({ games: 4, cleanSince: 1 });
  await review(c, '2026.02.04', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. O-O', 'white');
  expect(await plan()).toMatchObject({ games: 5, misses: 1, cleanSince: 2 });
});

it('applies the eight-game limit in play order before selecting a focus', async () => {
  const c = await client(await instance({ seed: 'empty' }));
  for (const reply of ['e5', 'c5', 'e6', 'c6', 'd5', 'd6', 'g6']) {
    await review(c, '2026.03.02', `1. e4 ${reply}`, 'white');
  }
  await review(c, '2026.03.01', '10... dxe4 11. Bxf7+', 'white', beforeCapture);
  expect(await c.request('profile.practice', {})).toMatchObject({ topic: 'capture' });
  await review(c, '2026.03.03', '1. e4 Nf6', 'white');
  expect(await c.request('profile.practice', {})).toBeNull();
});
