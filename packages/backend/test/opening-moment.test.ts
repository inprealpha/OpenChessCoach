// The key moment a Review opens on: what a mistake cost against people, not only what the Engine says (ADR 0021).
import { expect, it, vi } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { getGame } from '../src/games.ts';
import { givenBack, openingMoment } from '../src/opening-moment.ts';
import { sampleGrades } from '../src/sample-review.ts';
import { client, instance } from './helpers.ts';
import sample from '../../../data/sample-review.json' with { type: 'json' };

/** Replies of which only a1a2 keeps what the mistake gave: a1a4, which the Engine didn't list, counts as the worst listed. */
const replies = { candidates: [{ uci: 'a1a2', score: { cp: 600 } }, { uci: 'a1a3', score: { cp: 0 } }] } as unknown as GradedMove;
const game = (losses: Record<number, number>) => Array.from({ length: 30 }, (_, i) => ({ ...replies, ply: i + 1, winLoss: losses[i + 1] ?? 0 }) as GradedMove);
const punished = new Map([['a1a2', 1]]);
const missed = new Map([['a1a4', 0.98], ['a1a2', 0.02]]);

it('counts what the likely replies give back, and none of what hardly anybody plays', () => {
  expect(givenBack(replies, punished)).toBe(0);
  expect(givenBack(replies, missed)).toBeCloseTo(0.8, 1);
  expect(givenBack({ candidates: [] }, punished)).toBe(0);
});

it('opens on the mistake opponents punish, and asks no more than it needs', async () => {
  const graded = game({ 5: 0.7, 11: 0.5, 21: 0.4 });
  const moments = graded.filter((m) => m.winLoss);
  const ask = vi.fn(async (ply: number) => (ply === 5 ? missed : punished));
  expect(await openingMoment(moments, graded, ask)).toBe(11);
  expect(ask.mock.calls).toEqual([[5], [11]]);
  expect(await openingMoment(moments, graded, async () => punished)).toBe(5);
});

it('leaves the choice to the Engine without Maia-3, and with a single moment', async () => {
  const graded = game({ 5: 0.7, 11: 0.5 });
  expect(await openingMoment(graded.filter((m) => m.winLoss), graded, async () => undefined)).toBeUndefined();
  expect(await openingMoment([graded[4]!], graded, async () => { throw new Error('asked'); })).toBeUndefined();
});

it('counts the whole loss of a mistake that ended the game', async () => {
  const graded = game({ 5: 0.7, 30: 0.6 });
  expect(await openingMoment(graded.filter((m) => m.winLoss), graded, async () => missed)).toBe(30);
});

it('saves the choice with the Review, asks for the opponent’s reply, and keeps it when the Coach writes', async () => {
  const app = await instance();
  const { context, db } = app.app;
  const own = getGame(db, 1);
  const graded = sampleGrades({ ...own, source: 'sample' }, sample)!;
  vi.spyOn(context.desktopEngine, 'gradeGame').mockResolvedValue(graded);
  const maia = vi.spyOn(context.temptingMoves, 'suggestMaia').mockImplementation(async ({ moves }) => {
    // Everybody finds the best reply, except to the costliest mistake.
    const listed = graded[moves.length]!.candidates;
    const reply = (maia.mock.calls.length === 1 ? listed.at(-1) : listed[0])!.uci;
    return { moves: [reply], probabilities: new Map([[reply, 1]]) };
  });
  const c = await client(app);
  const review = await c.request('review.start', { gameId: 1 });
  const chosen = review.moments.filter((m) => m.first);
  expect(chosen).toHaveLength(1);
  const costliest = Math.max(...review.moments.map((m) => review.moves[m.ply - 1]!.winLoss));
  expect(review.moves[chosen[0]!.ply - 1]!.winLoss).toBeLessThan(costliest);
  expect(review.moves[maia.mock.calls[0]![0].moves.length - 1]!.winLoss).toBe(costliest);
  app.coach.script({ kind: 'reply', reply: {} });
  const words = await c.request('review.explain', { gameId: 1, ply: chosen[0]!.ply });
  expect(words.moments.find((m) => m.first)?.ply).toBe(chosen[0]!.ply);
});
