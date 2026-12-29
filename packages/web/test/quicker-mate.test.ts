// The board beside a conversation: when a move that wins is not yet the checkmate that was asked for.
import { expect, it } from 'vitest';
import { slowerThanMate } from '../src/lib/quicker-mate.ts';

const best = (mate: number) => ({ uci: 'd1h5', san: 'Qh5+', score: { mate }, pv: ['d1h5'] });
const played = (uci: string, san: string, score: { mate: number } | { cp: number }) => ({ uci, san, playedScore: score });

it('doesn’t take a move that only wins for the checkmate that was there', () => {
  expect(slowerThanMate({ candidates: [best(1)], ...played('h2h3', 'h3', { cp: 1600 }) })).toBe(true);
  // Scored after the move: mate in one from there is mate in two from here.
  expect(slowerThanMate({ candidates: [best(1)], ...played('h2h3', 'h3', { mate: 1 }) })).toBe(true);
  expect(slowerThanMate({ candidates: [best(2)], ...played('h2h3', 'h3', { mate: 1 }) })).toBe(false);
  expect(slowerThanMate({ candidates: [best(2), { ...best(3), uci: 'h2h3' }], ...played('h2h3', 'h3', { mate: 3 }) })).toBe(true);
});

it('takes every checkmate that is as quick, and any winning move where the mate is long', () => {
  expect(slowerThanMate({ candidates: [best(1)], ...played('e1e8', 'Re8#', { mate: 1 }) })).toBe(false);
  expect(slowerThanMate({ candidates: [best(2)], ...played('d1h5', 'Qh5+', { mate: 2 }) })).toBe(false);
  expect(slowerThanMate({ candidates: [best(5)], ...played('h2h3', 'h3', { cp: 1600 }) })).toBe(false);
  expect(slowerThanMate({ candidates: [{ ...best(1), score: { cp: 900 } }], ...played('h2h3', 'h3', { cp: 800 }) })).toBe(false);
});
