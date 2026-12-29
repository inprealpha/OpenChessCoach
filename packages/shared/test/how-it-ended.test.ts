import { expect, it } from 'vitest';
import type { GradedMove } from '../src/analysis.ts';
import type { Score } from '../src/engine.ts';
import { endingMove } from '../src/how-it-ended.ts';

/** Black's moves of a lost game, each with the best score they had and the one after the move played. */
const lost = (...scores: [best: Score, played: Score][]) => ({
  playerSide: 'black' as const, result: '1-0', moments: [] as { ply: number }[],
  moves: scores.map(([best, playedScore], i) => ({ ply: i * 2 + 2, side: 'black', san: 'Kh8', fenBefore: `6k1/8/8/8/8/8/8/6K1 b - - 0 ${i + 1}`, playedScore, candidates: [{ score: best }] }) as unknown as GradedMove),
});
const say = (review: ReturnType<typeof lost>) => {
  const said = endingMove(review as unknown as Parameters<typeof endingMove>[0]);
  return said && `${said.label} ${said.did}`;
};
const cp = (n: number): Score => ({ cp: n });
const mate = (n: number): Score => ({ mate: n });

it('names the mate let through at the end of a game that was lost already', () => {
  expect(say(lost([cp(-900), cp(-950)], [cp(-950), mate(-2)], [mate(-1), mate(-1)]))).toBe('2… Kh8 let White mate in 2.');
});

it('names a mate the Player missed before the one that ended the game', () => {
  expect(say(lost([mate(1), cp(1500)], [cp(-900), mate(-1)]))).toBe('1… Kh8 missed mate in 1.');
});

it('says nothing where a key moment shows it, or where it didn’t end the game', () => {
  const end = lost([cp(-900), mate(-1)]);
  expect(say({ ...end, moments: [{ ply: 2 }] })).toBeUndefined();
  // White overlooked it and won later; mated anyway; a mate nobody follows; the Player won.
  expect(say(lost([cp(-900), mate(-1)], [cp(-900), cp(-900)], [cp(-900), cp(-900)], [cp(-900), cp(-900)]))).toBeUndefined();
  expect(say(lost([mate(-3), mate(-2)]))).toBeUndefined();
  expect(say(lost([cp(-900), mate(-6)]))).toBeUndefined();
  expect(say({ ...end, result: '0-1' })).toBeUndefined();
});
